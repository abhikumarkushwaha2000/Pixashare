(() => {
    const root=document.querySelector("[data-image-compressor]");
    if(!root)return;
    const q=(selector)=>root.querySelector(selector);
    const fileInput=q("[data-compress-file]"),dropzone=q("[data-compress-dropzone]"),qualityInput=q("[data-compress-quality]"),downloadButton=q("[data-compress-download]"),uploadNew=q("[data-compress-upload-new]"),message=q("[data-compress-message]");
    let image=null,file=null,sourceUrl="",resultUrl="",compressedBlob=null,previewTimer=0,generation=0;
    const say=(text,error=false)=>{message.textContent=text;message.classList.toggle("is-error",error);};
    const formatSize=(bytes)=>bytes<1024*1024?(bytes/1024).toFixed(1)+" KB":(bytes/1024/1024).toFixed(2)+" MB";
    const selectedFormat=()=>q('[data-compress-format]:checked').value;
    const setReady=(ready)=>{
        root.querySelectorAll("[data-compress-format]").forEach((input)=>input.disabled=!ready);
        qualityInput.disabled=!ready||selectedFormat()==="image/png";
        uploadNew.disabled=!ready;
        downloadButton.disabled=!ready||!compressedBlob;
    };
    const updateSavings=(blob)=>{
        const saved=file.size-blob.size,percent=file.size?100*saved/file.size:0;
        q("[data-original-size]").textContent=formatSize(file.size);
        q("[data-compressed-size]").textContent=formatSize(blob.size);
        q("[data-metric-savings]").textContent=saved>=0?formatSize(saved)+" ("+percent.toFixed(0)+"%)":"No savings · "+Math.abs(percent).toFixed(0)+"% larger";
    };
    const clearResult=()=>{
        compressedBlob=null;
        if(resultUrl){URL.revokeObjectURL(resultUrl);resultUrl="";}
        const preview=q("[data-compressed-preview]");preview.src=sourceUrl;preview.hidden=!image;
        setReady(Boolean(image));
    };
    const generatePreview=async(token)=>{
        if(!image||!file||token!==generation)return;
        const format=selectedFormat(),quality=Number(qualityInput.value)/100,canvas=document.createElement("canvas");
        canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
        const context=canvas.getContext("2d");
        if(format==="image/jpeg"){context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height);}
        try{
            context.drawImage(image,0,0,canvas.width,canvas.height);
            const blob=await new Promise((resolve,reject)=>canvas.toBlob((value)=>value?resolve(value):reject(new Error("Your browser could not compress this image.")),format,quality));
            if(token!==generation)return;
            compressedBlob=blob;
            if(resultUrl)URL.revokeObjectURL(resultUrl);
            resultUrl=URL.createObjectURL(blob);
            const compressedPreview=q("[data-compressed-preview]");compressedPreview.src=resultUrl;compressedPreview.hidden=false;
            updateSavings(blob);setReady(true);say("Preview updated locally · "+Math.round(quality*100)+"% quality.");
        }catch(error){if(token===generation){clearResult();say(error.message||"Could not create the compressed preview.",true);}}
        finally{canvas.width=canvas.height=1;}
    };
    const schedulePreview=()=>{
        if(!image)return;
        const token=++generation;window.clearTimeout(previewTimer);compressedBlob=null;downloadButton.disabled=true;
        q("[data-quality-output]").textContent=qualityInput.value+"%";
        q("[data-compressed-preview]").hidden=false;
        say("Updating compressed preview…");previewTimer=window.setTimeout(()=>generatePreview(token),160);
    };
    const revokeUrls=()=>{if(sourceUrl)URL.revokeObjectURL(sourceUrl);if(resultUrl)URL.revokeObjectURL(resultUrl);sourceUrl="";resultUrl="";};
    const loadFile=(selected)=>{
        if(!selected)return;
        if(!selected.type.startsWith("image/")){say("Please choose an image file.",true);return;}
        window.clearTimeout(previewTimer);generation++;revokeUrls();compressedBlob=null;file=selected;
        const token=generation;sourceUrl=URL.createObjectURL(selected);const nextImage=new Image(),nextUrl=sourceUrl;
        nextImage.onload=()=>{
            if(token!==generation)return;
            image=nextImage;q("[data-compress-empty]").hidden=true;q("[data-compress-dropzone]").hidden=false;
            q("[data-compress-stats]").hidden=false;q("[data-compressed-preview]").src=sourceUrl;q("[data-compressed-preview]").hidden=false;
            q("[data-original-size]").textContent=formatSize(selected.size);q("[data-quality-output]").textContent=qualityInput.value+"%";
            q("[data-compress-upload-new]").disabled=false;setReady(true);schedulePreview();
        };
        nextImage.onerror=()=>{if(token!==generation)return;URL.revokeObjectURL(nextUrl);sourceUrl="";file=null;image=null;q("[data-compress-dropzone]").hidden=false;q("[data-compress-empty]").hidden=false;q("[data-compressed-preview]").hidden=true;q("[data-compress-stats]").hidden=true;setReady(false);say("This image could not be opened by your browser.",true);};
        nextImage.src=sourceUrl;
    };
    fileInput.addEventListener("change",()=>loadFile(fileInput.files[0]));
    uploadNew.addEventListener("click",()=>{fileInput.value="";fileInput.click();});
    dropzone.addEventListener("dragover",(event)=>{event.preventDefault();dropzone.classList.add("is-dragging");});
    dropzone.addEventListener("dragleave",(event)=>{if(!dropzone.contains(event.relatedTarget))dropzone.classList.remove("is-dragging");});
    dropzone.addEventListener("drop",(event)=>{event.preventDefault();dropzone.classList.remove("is-dragging");loadFile(event.dataTransfer.files[0]);});
    dropzone.addEventListener("click",(event)=>{if(image&&event.target!==fileInput)event.preventDefault();});
    qualityInput.addEventListener("input",schedulePreview);
    root.querySelectorAll("[data-compress-format]").forEach((input)=>input.addEventListener("change",()=>{
        const png=selectedFormat()==="image/png";qualityInput.disabled=png;
        q("[data-quality-note]").textContent=png?"PNG is lossless; quality does not affect its file size.":"Lower quality usually creates a smaller JPG/WebP file.";
        schedulePreview();
    }));
    downloadButton.addEventListener("click",()=>{
        if(!compressedBlob||!file)return;
        const extension=compressedBlob.type==="image/jpeg"?"jpg":compressedBlob.type==="image/webp"?"webp":"png";
        const stem=file.name.replace(/\.[^.]+$/u,"").replace(/[^\p{L}\p{N}_-]+/gu,"-")||"image";
        const url=URL.createObjectURL(compressedBlob),link=document.createElement("a");link.href=url;link.download=stem+"-compressed."+extension;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
        window.pixaToolAnalytics?.download();say("Compressed image downloaded · "+formatSize(compressedBlob.size)+".");
    });
    setReady(false);
})();
