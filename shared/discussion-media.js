/* Small inline images remain in the same protected discussion record. */
(function(root, factory) {
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.WebttsDiscussionMedia=api;
})(globalThis,()=> {
  'use strict';
  const max=65536, prefix='data:image/jpeg;base64,';
  const valid=value=>typeof value==='string' && value.length<=max &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value);
  async function encode(file){
    if(!file || !/^image\/(png|jpeg|webp)$/.test(file.type))
      throw Error('Chỉ nhận ảnh PNG, JPG hoặc WebP.');
    if(file.size<1 || file.size>5*1024*1024) throw Error('Ảnh nguồn tối đa 5 MB.');
    let image; try {image=await createImageBitmap(file);} catch {throw Error('Không đọc được ảnh.');}
    try {
      if(!image.width||!image.height||image.width*image.height>24000000)throw Error('Ảnh quá lớn. Hãy cắt phần cần gửi.');
      const canvas=document.createElement('canvas');
      for(const bound of [960,760,600,480,360]){
        const scale=Math.min(bound/Math.max(image.width,image.height),1);
        canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
        const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        for(const quality of [0.86,0.72,0.60]){
          const data=canvas.toDataURL('image/jpeg',quality);
          if(valid(data))return data;
        }
      }
      throw Error('Không nén được ảnh. Hãy cắt phần cần minh họa.');
    } finally {image.close();}
  }
  function math(node) {
    try {globalThis.renderMathInElement?.(node,{delimiters:[
      {left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false},
      {left:'\\(',right:'\\)',display:false},{left:'\\[',right:'\\]',display:true}
    ], ignoredClasses:['ql-formula','katex'],throwOnError:false,trust:false,maxExpand:150,maxSize:20});} catch {}
    return node;
  }
  function bindPreview(input,preview,read=()=>input.value) {
    let timer; const queue=()=>{clearTimeout(timer);timer=setTimeout(()=>{
      const text=String(read()||'').slice(0,5000);
      preview.hidden=!text.trim(); preview.textContent=text; if(!preview.hidden)math(preview);
    },180);};
    input.addEventListener('input',queue);queue();return queue;
  }
  function pasteImage(input,accept) {
    input.addEventListener('paste',e=>{
      const file=Array.from(e.clipboardData?.items||[]).find(i=>i.kind==='file' && i.type.startsWith('image/'))?.getAsFile()
        || Array.from(e.clipboardData?.files||[]).find(f=>f.type.startsWith('image/'));
      if(file){e.preventDefault();e.stopImmediatePropagation();accept(file);}
    },true);
  }
  function image(data, label='Ảnh đính kèm') {
    if(!valid(data))return null;
    const img=document.createElement('img');img.alt=label;img.loading='lazy';img.decoding='async';img.src=data;
    img.style.maxWidth='100%';img.style.maxHeight='440px';img.style.height='auto'; return img;
  }
  return {max,prefix,valid,encode,math,bindPreview,pasteImage,image};
});
