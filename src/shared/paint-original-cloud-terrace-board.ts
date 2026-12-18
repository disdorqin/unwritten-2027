export function paintOriginalCloudTerraceBoard(context:CanvasRenderingContext2D){
  context.fillStyle='#4b3426';context.fillRect(0,0,512,208);
  context.strokeStyle='#caa572';context.lineWidth=8;context.strokeRect(15,15,482,178);
  context.textAlign='center';context.textBaseline='middle';
  context.fillStyle='#f3dfbe';context.font='bold 53px sans-serif';
  context.fillText('云海台',256,77);
  context.font='27px sans-serif';context.fillText('休憩 · 观景 · 旅人留物',256,147);
}
