// Discard only the excess margin on the roomier side of a cutout or flat-backed photo.
function balancedImageBounds(data,width,height){
  const full={x:0,y:0,width,height};
  const transparent=data[3]===0;
  function background(x,y){
    const i=4*(y*width+x);
    return transparent?data[i+3]===0:
      data[i]===data[0]&&data[i+1]===data[1]&&data[i+2]===data[2]&&data[i+3]===data[3];
  }
  if(!transparent){
    for(let x=0;x<width;x++)if(!background(x,0)||!background(x,height-1))return full;
    for(let y=0;y<height;y++)if(!background(0,y)||!background(width-1,y))return full;
  }
  let left=width,right=-1,top=height,bottom=-1;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if(background(x,y))continue;
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  if(right<0)return full;
  const dx=left-(width-1-right),dy=top-(height-1-bottom);
  return {x:Math.max(0,dx),y:Math.max(0,dy),width:width-Math.abs(dx),height:height-Math.abs(dy)};
}
// Estimate the visible object's horizontal centre only on a consistent backdrop.
function thumbnailCentre(data,w,h){
  const rgb=i=>[data[i],data[i+1],data[i+2]];
  const distance=(a,b)=>Math.max(...a.map((v,k)=>Math.abs(v-b[k])));
  const corners=[0,w-1,w*(h-1),w*h-1].map(i=>i*4);
  const clear=corners.every(i=>data[i+3]<16);
  const bg=rgb(0);
  if(!clear&&corners.some(i=>data[i+3]<245||distance(rgb(i),bg)>28))return .5;
  let left=w,right=-1,count=0;
  for(let i=0;i<w*h;i++){
    if(data[i*4+3]<96||(!clear&&distance(rgb(i*4),bg)<65))continue;
    left=Math.min(left,i%w);right=Math.max(right,i%w);count++;
  }
  if(count<w*h*.02||left===0||right===w-1)return .5;
  return (left+right+1)/(2*w);
}
module.exports={balancedImageBounds,thumbnailCentre};
