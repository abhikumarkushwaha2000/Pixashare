(() => {
    const root=document.querySelector("[data-resize-tool]");
    if(!root)return;
    const q=(selector)=>root.querySelector(selector);
    const fileInput=q("[data-resize-file]"),dropzone=q("[data-resize-dropzone]"),preview=q("[data-resize-preview]"),context=preview.getContext("2d");
    const mode=q("[data-resize-mode]"),widthInput=q("[data-resize-width]"),heightInput=q("[data-resize-height]"),percentInput=q("[data-resize-percent]"),lock=q("[data-resize-lock]"),downloadButton=q("[data-resize-download]"),uploadNew=q("[data-upload-new]"),message=q("[data-resize-message]");
    const maxDimension=10000,maxPixels=40000000;
    let image=null,file=null,ratio=1,objectUrl="";
    const say=(text,error=false)=>{message.textContent=text;message.classList.toggle("is-error",error);};
    const dimensions=()=>{
        if(!image)return{width:0,height:0};
        if(mode.value==="percentage"){
            const percent=Math.max(1,Math.min(200,Number(percentInput.value)||100));
            return{width:Math.max(1,Math.round(image.naturalWidth*percent/100)),height:Math.max(1,Math.round(image.naturalHeight*percent/100))};
        }
        return{width:Math.max(1,Math.round(Number(widthInput.value)||image.naturalWidth)),height:Math.max(1,Math.round(Number(heightInput.value)||image.naturalHeight))};
    };
    const updatePreview=()=>{
        if(!image)return;
        const target=dimensions(),scale=Math.min(1,1600/Math.max(target.width,target.height));
        preview.width=Math.max(1,Math.round(target.width*scale));preview.height=Math.max(1,Math.round(target.height*scale));
        context.clearRect(0,0,preview.width,preview.height);context.drawImage(image,0,0,preview.width,preview.height);
        q("[data-resize-percent-output]").textContent=Math.max(1,Math.min(200,Number(percentInput.value)||100))+"%";
        q("[data-preview-dimensions]").textContent=target.width.toLocaleString()+" × "+target.height.toLocaleString()+" px";
        if(target.width>maxDimension||target.height>maxDimension||target.width*target.height>maxPixels)say("This size is too large for reliable browser export. Use up to 10,000 px per side and 40 megapixels.",true);
        else say("Preview updates locally as you change the resize settings.");
    };
    const setReady=(ready)=>{
        [mode,widthInput,heightInput,percentInput,lock,downloadButton,...root.querySelectorAll("[data-resize-format]")].forEach((control)=>control.disabled=!ready);
        uploadNew.disabled=!ready;
    };
    const reset=()=>{
        image=null;file=null;ratio=1;
        if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl="";}
        fileInput.value="";preview.hidden=true;q("[data-resize-empty]").hidden=false;q("[data-resize-source]").hidden=true;q("[data-preview-dimensions]").hidden=true;
        context.clearRect(0,0,preview.width,preview.height);setReady(false);say("Choose an image to start resizing.");
    };
    const loadFile=(selected)=>{
        if(!selected)return;
        if(!selected.type.startsWith("image/")){say("Please choose an image file.",true);return;}
        if(objectUrl)URL.revokeObjectURL(objectUrl);
        objectUrl=URL.createObjectURL(selected);const nextImage=new Image();
        nextImage.onload=()=>{
            image=nextImage;file=selected;ratio=image.naturalWidth/image.naturalHeight;
            mode.value="pixels";widthInput.value=String(image.naturalWidth);heightInput.value=String(image.naturalHeight);percentInput.value="100";lock.checked=true;
            q("[data-resize-empty]").hidden=true;preview.hidden=false;q("[data-resize-source]").hidden=false;q("[data-preview-dimensions]").hidden=false;
            q("[data-resize-filename]").textContent=selected.name;q("[data-resize-original]").textContent=image.naturalWidth.toLocaleString()+" × "+image.naturalHeight.toLocaleString()+" px · "+(selected.size<1048576?(selected.size/1024).toFixed(1)+" KB":(selected.size/1048576).toFixed(2)+" MB");
            q("[data-pixel-fields]").hidden=false;q("[data-percentage-field]").hidden=true;setReady(true);updatePreview();
        };
        nextImage.onerror=()=>{URL.revokeObjectURL(objectUrl);objectUrl="";say("This image could not be opened by your browser.",true);};
        nextImage.src=objectUrl;
    };
    mode.addEventListener("change",()=>{
        const percentage=mode.value==="percentage";
        q("[data-pixel-fields]").hidden=percentage;q("[data-percentage-field]").hidden=!percentage;
        q("[data-resize-lock-row]").hidden=percentage;lock.disabled=percentage||!image;
        updatePreview();
    });
    widthInput.addEventListener("input",()=>{
        if(image&&lock.checked)heightInput.value=String(Math.max(1,Math.round((Number(widthInput.value)||1)/ratio)));
        updatePreview();
    });
    heightInput.addEventListener("input",()=>{
        if(image&&lock.checked)widthInput.value=String(Math.max(1,Math.round((Number(heightInput.value)||1)*ratio)));
        updatePreview();
    });
    percentInput.addEventListener("input",updatePreview);
    lock.addEventListener("change",()=>{if(lock.checked){const current=dimensions();ratio=current.width/current.height;}updatePreview();});
    fileInput.addEventListener("change",()=>loadFile(fileInput.files[0]));
    uploadNew.addEventListener("click",()=>{fileInput.value="";fileInput.click();});
    dropzone.addEventListener("click",(event)=>{if(image&&event.target!==fileInput)event.preventDefault();});
    dropzone.addEventListener("dragover",(event)=>{event.preventDefault();dropzone.classList.add("is-dragging");});
    dropzone.addEventListener("dragleave",(event)=>{if(!dropzone.contains(event.relatedTarget))dropzone.classList.remove("is-dragging");});
    dropzone.addEventListener("drop",(event)=>{event.preventDefault();dropzone.classList.remove("is-dragging");loadFile(event.dataTransfer.files[0]);});
    downloadButton.addEventListener("click",async()=>{
        if(!image||!file)return;
        const target=dimensions();
        if(target.width>maxDimension||target.height>maxDimension||target.width*target.height>maxPixels){say("This size is too large for reliable browser export. Use up to 10,000 px per side and 40 megapixels.",true);return;}
        const selectedFormat=q('[data-resize-format]:checked').value,output=document.createElement("canvas");output.width=target.width;output.height=target.height;
        const outputContext=output.getContext("2d");
        if(selectedFormat==="image/jpeg"){outputContext.fillStyle="#fff";outputContext.fillRect(0,0,target.width,target.height);}
        outputContext.drawImage(image,0,0,target.width,target.height);downloadButton.disabled=true;say("Preparing your resized image…");
        try{
            const blob=await new Promise((resolve,reject)=>output.toBlob((value)=>value?resolve(value):reject(new Error("The image could not be exported.")),selectedFormat,.92));
            const extension=blob.type==="image/jpeg"?"jpg":blob.type==="image/webp"?"webp":"png",stem=file.name.replace(/\.[^.]+$/u,"").replace(/[^\p{L}\p{N}_-]+/gu,"-")||"image";
            const link=document.createElement("a"),url=URL.createObjectURL(blob);link.href=url;link.download=stem+"-resized."+extension;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
            window.pixaToolAnalytics?.download();say("Resized image downloaded · "+target.width.toLocaleString()+" × "+target.height.toLocaleString()+" px.");
        }catch(error){say(error.message||"The image could not be exported.",true);}
        finally{downloadButton.disabled=false;output.width=output.height=1;}
    });
    setReady(false);
})();
