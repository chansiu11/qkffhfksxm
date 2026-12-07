// State representation for the independent eight-turn educational points contest.
// It does not read game state, player locations, inventory or network events.
export const POINTS_ROUNDS=8, POINTS_CAPACITY=4;
export function normalizePointsState(input){
 if(!input||typeof input!=='object')throw Error('가상 경기 상황을 입력하세요.');
 const {remaining,scoreDifference,points}=input;
 if(!Number.isInteger(remaining)||remaining<1||remaining>POINTS_ROUNDS)throw Error('남은 라운드는 1~8의 정수여야 합니다.');
 const played=POINTS_ROUNDS-remaining;
 if(!Number.isInteger(scoreDifference)||Math.abs(scoreDifference)>played||(played+scoreDifference)%2!==0)throw Error('진행한 라운드 수와 점수 차이가 맞지 않습니다.');
 if(!Number.isInteger(points)||points<0||points>POINTS_CAPACITY)throw Error('포인트는 0~4의 정수여야 합니다.');
 return {remaining,scoreDifference,points,played,ownScore:(played+scoreDifference)/2,otherScore:(played-scoreDifference)/2};
}
export function describePointsState(input){
 const s=normalizePointsState(input);
 return {...s,scoreStatus:s.scoreDifference===0?'동점':s.scoreDifference>0?'앞섬':'뒤처짐',progress:s.played/POINTS_ROUNDS,pointUsage:s.points/POINTS_CAPACITY};
}
export function pointsStateFromScores({ownScore,otherScore,points}={}){
 if(!Number.isInteger(ownScore)||!Number.isInteger(otherScore)||ownScore<0||otherScore<0||ownScore+otherScore>=POINTS_ROUNDS)throw Error('완료한 라운드는 0~7회여야 합니다.');
 return normalizePointsState({remaining:POINTS_ROUNDS-ownScore-otherScore,scoreDifference:ownScore-otherScore,points});
}
export function formatPointsState(input){
 const s=describePointsState(input);
 return '점수 '+s.ownScore+' : '+s.otherScore+' ('+s.scoreStatus+') · 완료 '+s.played+'/8 · 남은 '+s.remaining+'회 · 포인트 '+s.points+'/4';
}
