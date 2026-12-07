// Rules of the standalone abstract coin-like points experiment only.
export function pointsSuccessProbability(action){
 if(!Number.isInteger(action)||action<0||action>2)throw Error('invalid abstract action');
 return .25+.22*action;
}
