// Only the educational synthetic walking-curve model is accepted.
export const MODEL_KEY='ambient-walk-curve-v1';
export function validateWalkModel(m){
 const layers=[1,8,8,1],number=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1000,loss=v=>number(v)&&v>=0;
 if(!m||m.version!==1||m.kind!=='synthetic-walk-curve'||!Array.isArray(m.layers)||m.layers.length!==4||!layers.every((v,i)=>v===m.layers[i]))throw Error('지원하지 않는 모델');
 if(!Array.isArray(m.weights)||m.weights.length!==3||!Array.isArray(m.biases)||m.biases.length!==3)throw Error('잘못된 모델 구조');
 for(let i=0;i<3;i++){
  if(!Array.isArray(m.weights[i])||m.weights[i].length!==layers[i+1]||!m.weights[i].every(row=>Array.isArray(row)&&row.length===layers[i]&&row.every(number)))throw Error('잘못된 가중치');
  if(!Array.isArray(m.biases[i])||m.biases[i].length!==layers[i+1]||!m.biases[i].every(number))throw Error('잘못된 편향');
 }
 if(!loss(m.initialLoss)||!loss(m.finalLoss)||!Array.isArray(m.history)||m.history.length<1||m.history.length>101)throw Error('잘못된 학습 기록');
 let last=0;
 for(const h of m.history){if(!h||!Number.isInteger(h.epoch)||h.epoch<=last||h.epoch>500||!loss(h.loss))throw Error('잘못된 학습 기록');last=h.epoch;}
 if(Math.abs(m.history.at(-1).loss-m.finalLoss)>1e-8)throw Error('학습 기록 불일치');
 // Copy only recognized fields; never execute imported content.
 return {version:1,kind:m.kind,layers:[...layers],weights:m.weights.map(a=>a.map(row=>[...row])),biases:m.biases.map(row=>[...row]),initialLoss:m.initialLoss,finalLoss:m.finalLoss,history:m.history.map(({epoch,loss})=>({epoch,loss}))};
}
export function parseWalkModel(text){
 if(typeof text!=='string'||text.length>65536)throw Error('파일 크기 제한 초과');
 return validateWalkModel(JSON.parse(text));
}
export function saveLocalModel(storage,model){storage.setItem(MODEL_KEY,JSON.stringify(validateWalkModel(model)));}
export function loadLocalModel(storage){const text=storage.getItem(MODEL_KEY);return text===null?null:parseWalkModel(text);}
export function deleteLocalModel(storage){storage.removeItem(MODEL_KEY);}
