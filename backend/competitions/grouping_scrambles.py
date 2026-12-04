from django.db import transaction
from django.db.models import Max
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.cache import never_cache
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import AUTOMATIC_SCRAMBLE_GENERATOR, Competition, CompetitionGroup, GroupAssignment, ScrambleSet
from .services.solve_service import SolveService


EXTRA_SCRAMBLES = 2


class GeneratedSetSerializer(serializers.Serializer):
    group_id = serializers.IntegerField(min_value=1)
    round_id = serializers.IntegerField(min_value=1)
    scrambles = serializers.ListField(child=serializers.CharField(max_length=4096), min_length=1, max_length=5)
    extra_scrambles = serializers.ListField(
        child=serializers.CharField(max_length=4096), min_length=EXTRA_SCRAMBLES, max_length=EXTRA_SCRAMBLES,
    )


class ScrambleScopeSerializer(serializers.Serializer):
    wave_id = serializers.IntegerField(min_value=1, required=False)
    event = serializers.CharField(max_length=255, required=False)


class GeneratedBatchSerializer(ScrambleScopeSerializer):
    version = serializers.CharField(max_length=32)
    sets = GeneratedSetSerializer(many=True, allow_empty=False, max_length=8)
    regenerate_before = serializers.DateTimeField(required=False)


class ScrambleJobsQuerySerializer(ScrambleScopeSerializer):
    regenerate = serializers.BooleanField(default=False)
    regenerate_before = serializers.DateTimeField(required=False)


class ScrambleExportQuerySerializer(ScrambleScopeSerializer):
    group = serializers.IntegerField(min_value=1, required=False)
    round_id = serializers.IntegerField(min_value=1, required=False)


@never_cache
@api_view(["GET"])
@permission_classes([IsAuthenticated])
def group_scramble_export(request, competition_id):
    competition = get_object_or_404(Competition, pk=competition_id)
    serializer = ScrambleExportQuerySerializer(data=request.query_params)
    serializer.is_valid(raise_exception=True)
    sets = ScrambleSet.objects.with_scrambles().filter(group__wave__competition=competition)
    if group_id := serializer.validated_data.get("group"):
        get_object_or_404(CompetitionGroup, pk=group_id, wave__competition=competition)
        sets = sets.filter(group_id=group_id)
    if wave_id := serializer.validated_data.get("wave_id"):
        sets = sets.filter(group__wave_id=wave_id)
    if event := serializer.validated_data.get("event"):
        sets = sets.filter(competition_round__event__name=event)
    if round_id := serializer.validated_data.get("round_id"):
        sets = sets.filter(competition_round_id=round_id)
    sets = sets.select_related("group__wave", "competition_round__event").order_by(
        "group__wave__number", "group__number", "competition_round__event__name", "competition_round__number",
    )
    groups = {}
    for scramble_set in sets:
        group = scramble_set.group
        export = groups.setdefault(group.pk, {
            "number": group.number, "wave_number": group.wave.number, "wave_name": group.wave.name, "sets": [],
        })
        round_obj = scramble_set.competition_round
        export["sets"].append({
            "event": round_obj.event.name, "round": round_obj.number, "scrambles": scramble_set.scrambles,
            "extra_scrambles": scramble_set.extra_scrambles,
        })
    return Response({"competition_name": competition.name, "groups": list(groups.values())})


def scramble_targets(competition, regenerate_before=None, *, wave_id=None, event=None):
    scope = {"group__wave__competition": competition, "group__status": CompetitionGroup.Status.UPCOMING}
    if wave_id is not None:
        scope["group__wave_id"] = wave_id
    if event is not None:
        scope["competition_round__event__name"] = event
    existing = {
        (item.group_id, item.competition_round_id): item
        for item in ScrambleSet.objects.filter(**scope).defer("scrambles", "extra_scrambles")
    }
    assignments = GroupAssignment.objects.filter(
        role=GroupAssignment.Role.SOLVER, **scope,
    ).order_by("group_id", "competition_round_id").values_list(
        "group_id", "competition_round_id", "competition_round__event__name", "competition_round__event__average_type",
    ).distinct()
    targets = {}
    for group_id, round_id, event, average_type in assignments:
        key = (group_id, round_id)
        saved = existing.get(key)
        if saved is not None and (
            regenerate_before is None or saved.generator_name != AUTOMATIC_SCRAMBLE_GENERATOR
            or saved.released_at is not None
            or (saved.generated_at is not None and saved.generated_at >= regenerate_before)
        ):
            continue
        targets[key] = {
            "group_id": group_id, "round_id": round_id, "event": event,
            "attempts": SolveService.attempt_limit(average_type), "extras": EXTRA_SCRAMBLES,
        }
    return targets, existing


@never_cache
@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def group_scramble_sets(request, competition_id):
    if request.method == "GET":
        competition = get_object_or_404(Competition, pk=competition_id)
        query = ScrambleJobsQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        cutoff = query.validated_data.get("regenerate_before")
        if cutoff is None and query.validated_data["regenerate"]:
            cutoff = timezone.now()
        targets, _ = scramble_targets(competition, cutoff,
                                      wave_id=query.validated_data.get("wave_id"), event=query.validated_data.get("event"))
        result = {"missing": list(targets.values())}
        if cutoff is not None:
            result["regenerate_before"] = cutoff.isoformat()
        return Response(result)

    serializer = GeneratedBatchSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    batch = serializer.validated_data
    with transaction.atomic():
        # Match the lock order of both the grouping commands and Manage scrambles.
        competition = get_object_or_404(Competition.objects.select_for_update(), pk=competition_id)
        cutoff = batch.get("regenerate_before")
        if cutoff is not None and cutoff > timezone.now():
            raise ValidationError({"regenerate_before": "Use the scramble generation start time from the server."})
        targets, existing = scramble_targets(competition, cutoff, wave_id=batch.get("wave_id"), event=batch.get("event"))
        created = 0
        replaced = 0
        for item in batch["sets"]:
            round_id = item["round_id"]
            key = (item["group_id"], round_id)
            target = targets.pop(key, None)
            if target is None:
                # The group may have changed or received a manual set during generation.
                continue
            if len(item["scrambles"]) != target["attempts"]:
                raise ValidationError({"sets": "A scramble set does not match the current round's attempt count."})
            values = {
                "scrambles": item["scrambles"], "extra_scrambles": item["extra_scrambles"],
                "generator_version": batch["version"], "generated_at": timezone.now(),
            }
            if (saved := existing.get(key)) is not None:
                for field, value in values.items():
                    setattr(saved, field, value)
                saved.save(update_fields=list(values))
                replaced += 1
                continue
            last = ScrambleSet.objects.filter(competition_round_id=round_id).aggregate(last=Max("number"))["last"] or 0
            if last >= 32767:
                raise ValidationError({"sets": "A round has reached the scramble set number limit."})
            ScrambleSet.objects.create(
                group_id=target["group_id"], competition_round_id=round_id, number=last + 1,
                generator_name=AUTOMATIC_SCRAMBLE_GENERATOR, **values,
            )
            created += 1
    result = {"created": created, "missing": list(targets.values())}
    if cutoff is not None:
        result["replaced"] = replaced
    return Response(result)
