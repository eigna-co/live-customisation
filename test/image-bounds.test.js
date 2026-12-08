const assert=require('node:assert/strict');
const test=require('node:test');
const {balancedImageBounds}=require('../src/image-bounds');
test('uploaded cutouts and flat-backed images retain their subject and balanced margins',()=>{
  for(const alpha of [0,255]){
    const pixels=new Uint8ClampedArray(10*8*4);
    for(let i=3;i<pixels.length;i+=4)pixels[i]=alpha;
    for(let y=1;y<=2;y++)for(let x=5;x<=7;x++){
      const i=(10*y+x)*4;pixels[i]=200;pixels[i+3]=255;
    }
    assert.deepEqual(balancedImageBounds(pixels,10,8),{x:3,y:0,width:7,height:4});
    if(alpha===255){
      pixels[4]=1;
      assert.deepEqual(balancedImageBounds(pixels,10,8),{x:0,y:0,width:10,height:8});
    }
  }
});
