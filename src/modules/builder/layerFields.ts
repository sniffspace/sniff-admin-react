import type {BlockField,Catalogue} from './api';
import type {Layer} from './layers';

/** Lists only the settings that can affect this layer's current arrangement. */
export function layerFields(node:Layer,catalogue:Catalogue):Record<string,BlockField>{
  const fields=catalogue[node.type]?.fields??{};
  if(node.type!=='columns')return fields;
  const imageCard=node.blocks?.some(child=>child.type==='picture') && (node.blocks?.length??0)===2;
  const result={...fields};
  if(imageCard){delete result.count;delete result.split;}
  if(node.blocks?.length!==2)delete result.split;
  if(!imageCard)delete result.image_position;
  return result;
}
