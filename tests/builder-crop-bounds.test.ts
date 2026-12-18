import { it, expect } from 'vitest';
import { cropBounds,originalCrop } from '@/modules/builder/cropBounds';

it('reproduces the preview position for the left, centre, right and exact bottom edge',()=>{
  for (const [x,start] of [[0,0],[50,400],[100,800]] as const) {
    expect(cropBounds(1600,800,{...originalCrop,x,ratio:1})).toEqual({x:start,y:0,w:800,h:800});
  }
  expect(cropBounds(300,900,{...originalCrop,ratio:1,y:100})).toEqual({x:0,y:600,w:300,h:300});
  expect(cropBounds(1080,1920,originalCrop)).toEqual({x:0,y:0,w:1080,h:1920});
});
it('never samples beyond an edge, even at fractional ratios and extreme zoom',()=>{
  for (const ratio of [0,1,4/3,16/9,3,4/5,9/16]) for (const zoom of [99,100,101,399,400,401]) for (const x of [-1,0,1,99,100,101]) {
    const crop=cropBounds(851,523,{ratio,zoom,x,y:100-x})!;
    expect(crop.x>=0 && crop.y>=0 && crop.w>0 && crop.h>0 && crop.x+crop.w<=851 && crop.y+crop.h<=523).toBe(true);
  }
  expect(cropBounds(0,400,originalCrop)).toBeNull();
  expect(cropBounds(400,400,{...originalCrop,zoom:NaN})).toBeNull();
});
