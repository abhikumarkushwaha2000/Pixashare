(() => {
    const root=document.querySelector("[data-rotate-flip]");
    if(!root)return;
    const q=(selector)=>root.querySelector(selector);
    const fileInput=q("[data-rf-file]"),dropzone=q("[data-rf-dropzone]"),preview=q("[data-rf-preview]"),ctx=preview.getContext("2d");
    const angleRange=q("[data-rf-angle]"),angleNumber=q("[data-rf-angle-number]"),transparent=q("[data-rf-transparent]"),color=q("[data-rf-color]"),download=q("[data-rf-download]"),uploadNew=q("[data-rf-new]"),message=q("[data-rf-message]");
    let image=null,file=null,objectUrl="",angle=0,flipX=false,flipY=false;
    const say=(text,error=false)=>{message.textContent=text;message.classList.toggle("is-error",error);};
    const setReady=(ready)=>{root.querySelectorAll("button[data-rf-add-angle],button[data-rf-flip],input[data-rf-angle],input[data-rf-angle-number],input[data-rf-color],input[data-rf-transparent],input[data-rf-format]").forEach((control)=>control.disabled=!ready);download.disabled=!ready;uploadNew.disabled=!ready;};
    const render=(exporting=false)=>{
        if(!image)return null;
        const radians=angle*Math.PI/180,cos=Math.abs(Math.cos(radians)),sin=Math.abs(Math.sin(radians));
        const outWidth=Math.max(1,Math.ceil(image.naturalWidth*cos+image.naturalHeight*sin)),outHeight=Math.max(1,Math.ceil(image.naturalWidth*sin+image.naturalHeight*cos));
        const scale=exporting?1:Math.min(1,1400/Math.max(outWidth,outHeight));
        const width=Math.max(1,Math.round(outWidth*scale)),height=Math.max(1,Math.round(outHeight*scale));
        if(width*height>40000000){say("This image is too large for reliable browser export (maximum 40 megapixels).",true);return null;}
        const canvas=exporting?document.createElement("canvas"):preview;canvas.width=width;canvas.height=height;
        const context=exporting?canvas.getContext("2d"):ctx;
        context.clearRect(0,0,width,height);
        if(!transparent.checked||(exporting&&root.querySelector("[data-rf-format]:checked").value==="image/jpeg")){context.fillStyle=color.value;context.fillRect(0,0,width,height);}
        context.save();context.translate(width/2,height/2);context.rotate(radians);context.scale(flipX?-1:1,flipY?-1:1);context.drawImage(image,-image.naturalWidth*scale/2,-image.naturalHeight*scale/2,image.naturalWidth*scale,image.naturalHeight*scale);context.restore();
        if(!exporting){preview.hidden=false;q("[data-rf-empty]").hidden=true;q("[data-rf-dimensions]").textContent=`${outWidth.toLocaleString()} × ${outHeight.toLocaleString()} px`;say("Adjustments are previewed on your device. Your original file is unchanged.");}
        return canvas;
    };
    const normalize=(value)=>Math.max(-180,Math.min(180,Math.round(Number(value)||0)));
    const updateAngle=(value)=>{angle=normalize(value);angleRange.value=String(angle);angleNumber.value=String(angle);render();};
    const reset=()=>{image=null;file=null;angle=0;flipX=false;flipY=false;if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl="";}fileInput.value="";preview.hidden=true;q("[data-rf-empty]").hidden=false;q("[data-rf-source]").hidden=true;q("[data-rf-dimensions]").textContent="";ctx.clearRect(0,0,preview.width,preview.height);angleRange.value="0";angleNumber.value="0";root.querySelectorAll("[data-rf-flip]").forEach((button)=>button.setAttribute("aria-pressed","false"));setReady(false);say("Choose an image to start.");};
    const loadFile=(selected)=>{if(!selected)return;if(!selected.type.startsWith("image/")){say("Please choose an image file.",true);return;}if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(selected);const nextImage=new Image();nextImage.onload=()=>{image=nextImage;file=selected;angle=0;flipX=false;flipY=false;angleRange.value="0";angleNumber.value="0";root.querySelectorAll("[data-rf-flip]").forEach((button)=>button.setAttribute("aria-pressed","false"));q("[data-rf-filename]").textContent=selected.name;q("[data-rf-original]").textContent=`${image.naturalWidth.toLocaleString()} × ${image.naturalHeight.toLocaleString()} px`;q("[data-rf-source]").hidden=false;setReady(true);color.disabled=transparent.checked;render();};nextImage.onerror=()=>{URL.revokeObjectURL(objectUrl);objectUrl="";say("This image could not be opened by your browser.",true);};nextImage.src=objectUrl;};
    fileInput.addEventListener("change",()=>loadFile(fileInput.files[0]));
    ["dragenter","dragover"].forEach((name)=>dropzone.addEventListener(name,(event)=>{event.preventDefault();dropzone.classList.add("is-dragging");}));
    ["dragleave","drop"].forEach((name)=>dropzone.addEventListener(name,(event)=>{event.preventDefault();dropzone.classList.remove("is-dragging");}));
    dropzone.addEventListener("drop",(event)=>loadFile(event.dataTransfer.files[0]));
    angleRange.addEventListener("input",()=>updateAngle(angleRange.value));angleNumber.addEventListener("input",()=>updateAngle(angleNumber.value));
    root.querySelectorAll("[data-rf-add-angle]").forEach((button)=>button.addEventListener("click",()=>updateAngle(((angle+Number(button.dataset.rfAddAngle)+180)%360+360)%360-180)));
    root.querySelectorAll("[data-rf-flip]").forEach((button)=>button.addEventListener("click",()=>{if(button.dataset.rfFlip==="horizontal")flipX=!flipX;else flipY=!flipY;button.setAttribute("aria-pressed",String(button.getAttribute("aria-pressed")!=="true"));render();}));
    [transparent,color,...root.querySelectorAll("[data-rf-format]")].forEach((control)=>control.addEventListener("input",()=>render()));
    transparent.addEventListener("change",()=>{color.disabled=transparent.checked;render();});
    root.querySelectorAll("[data-rf-format]").forEach((radio)=>radio.addEventListener("change",()=>render()));
    uploadNew.addEventListener("click",reset);
    download.addEventListener("click",()=>{const canvas=render(true);if(!canvas)return;const type=root.querySelector("[data-rf-format]:checked").value;canvas.toBlob((blob)=>{if(!blob){say("Could not export this image.",true);return;}const link=document.createElement("a"),stem=(file?.name||"image").replace(/\.[^.]+$/,""),extension=type==="image/jpeg"?"jpg":type.split("/")[1];link.href=URL.createObjectURL(blob);link.download=`${stem}-rotated.${extension}`;link.click();window.pixaToolAnalytics?.download();setTimeout(()=>URL.revokeObjectURL(link.href),1000);say("Your transformed image has been downloaded.");},type,0.92);});
    window.addEventListener("beforeunload",()=>{if(objectUrl)URL.revokeObjectURL(objectUrl);});
})();
