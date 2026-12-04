import ManageScrambles, {type ScrambleGroup} from "@/app/admin/competitions/[slug]/scrambles/ManageScrambles";
const rounds = [
 {id:1,event:"3x3",number:1,attempt_limit:5},
 {id:2,event:"2x2",number:1,attempt_limit:5},
 {id:3,event:"3x3",number:2,attempt_limit:5},
];
const groups: ScrambleGroup[] = [
 {id:1,waveId:10,wave_number:1,wave_name:"Morning",number:1,roundIds:[1,2],status:"upcoming"},
 {id:2,waveId:10,wave_number:1,wave_name:"Morning",number:2,roundIds:[1],status:"active"},
 {id:3,waveId:20,wave_number:2,wave_name:"Afternoon",number:1,roundIds:[3],status:"finished"},
 {id:4,waveId:20,wave_number:2,wave_name:"Afternoon",number:2,roundIds:[2],status:"finished"},
];
export default async function Page({ searchParams }: {searchParams: Promise<{done?:string}>}) {
 const {done} = await searchParams;
 return <main className="mx-auto max-w-6xl p-6"><ManageScrambles competitionId={1} rounds={rounds}
 groups={done ? groups.map(group=>({...group,status:"finished"})) : groups}/></main>;
}
