(() => {
    const root=document.querySelector("[data-remove-bg-tool]");
    if(!root)return;
    const q=(selector)=>root.querySelector(selector),fileInput=q("[data-bg-file]"),dropzone=q("[data-bg-dropzone]"),originalCanvas=q("[data-bg-original]"),originalContext=originalCanvas.getContext("2d",{willReadFrequently:true}),resultCanvas=q("[data-bg-result]"),resultContext=resultCanvas.getContext("2d"),downloadButton=q("[data-bg-download]"),newButton=q("[data-bg-new]"),message=q("[data-bg-message]"),toleranceInput=q("[data-bg-tolerance]"),softnessInput=q("[data-bg-softness]");
    const maxExportPixels=16000000,maxPreviewSide=1200;
    let image=null,sourceFile=null,sourceUrl="",background={r:255,g:255,b:255},picking=false,exportReady=false,previewTimer=0;
    const say=(text,error=false)=>{message.textContent=text;message.classList.toggle("is-error",error);};
    const hexColor=(color)=>"#"+[color.r,color.g,color.b].map((v)=>Math.round(v).toString(16).padStart(2,"0")).join("").toUpperCase();
    const fromHex=(hex)=>({r:parseInt(hex.slice(1,3),16),g:parseInt(hex.slice(3,5),16),b:parseInt(hex.slice(5,7),16)});
    const updateColorUI=(activeButton=null)=>{
        q("[data-bg-current]").style.backgroundColor=hexColor(background);q("[data-bg-current-preview]").style.backgroundColor=hexColor(background);q("[data-bg-custom]").value=hexColor(background).toLowerCase();
        root.querySelectorAll("[data-bg-swatch]").forEach((button)=>{const selected=button===activeButton;button.classList.toggle("is-selected",selected);button.setAttribute("aria-pressed",String(selected));});
    };
    const colorDistance=(data,index)=>Math.max(Math.abs(data[index]-background.r),Math.abs(data[index+1]-background.g),Math.abs(data[index+2]-background.b));
    const removeConnectedBackground=(source)=>{
        const width=source.width,height=source.height,pixels=source.data,total=width*height,tolerance=Number(toleranceInput.value)*1.8,softness=Number(softnessInput.value)*1.25,limit=tolerance+softness,mask=new Uint8Array(total),queue=new Int32Array(total);let head=0,tail=0;
        const seed=(index)=>{if(mask[index]||colorDistance(pixels,index)>limit)return;mask[index]=1;queue[tail++]=index;};
        for(let x=0;x<width;x++){seed(x);if(height>1)seed((height-1)*width+x);}
        for(let y=1;y<height-1;y++){seed(y*width);if(width>1)seed(y*width+width-1);}
        while(head<tail){const index=queue[head++],x=index%width;
            if(x>0)seed(index-1);if(x+1<width)seed(index+1);if(index>=width)seed(index-width);if(index+width<total)seed(index+width);
        }
        const output=new ImageData(new Uint8ClampedArray(pixels),width,height),out=output.data;
        for(let index=0;index<total;index++)if(mask[index]){
            const distance=colorDistance(pixels,index),alpha=distance<=tolerance||softness===0?0:Math.max(0,Math.min(1,(distance-tolerance)/softness));
            out[index*4+3]=Math.round(pixels[index*4+3]*alpha);
        }
        return output;
    };
    const processPreview=()=>{
        if(!image)return;
        window.clearTimeout(previewTimer);previewTimer=0;
        try{
            const source=originalContext.getImageData(0,0,originalCanvas.width,originalCanvas.height);
            resultCanvas.width=source.width;resultCanvas.height=source.height;resultContext.putImageData(removeConnectedBackground(source),0,0);
            exportReady=image.naturalWidth*image.naturalHeight<=maxExportPixels;downloadButton.disabled=!exportReady;say(exportReady?"Transparent preview ready · selected background colour "+hexColor(background)+".":"Preview ready. This browser can export up to 16 megapixels; use a smaller image to download.",!exportReady);
        }catch(error){exportReady=false;downloadButton.disabled=true;say(error.message||"Could not process this image preview.",true);}
    };
    const schedulePreview=()=>{if(!image)return;exportReady=false;downloadButton.disabled=true;say("Updating transparent preview…");window.clearTimeout(previewTimer);previewTimer=window.setTimeout(processPreview,130);};
    const setControls=(ready)=>{
        toleranceInput.disabled=!ready;softnessInput.disabled=!ready;q("[data-bg-pick]").disabled=!ready;newButton.disabled=!ready;
        if(!ready)downloadButton.disabled=true;
    };
    const reset=()=>{
        window.clearTimeout(previewTimer);if(sourceUrl)URL.revokeObjectURL(sourceUrl);sourceUrl="";image=null;sourceFile=null;picking=false;exportReady=false;
        fileInput.value="";originalCanvas.width=originalCanvas.height=1;resultCanvas.width=resultCanvas.height=1;
        root.querySelectorAll(".remove-bg-setting").forEach((setting)=>{setting.open=false;});
        q("[data-bg-previews]").hidden=true;dropzone.hidden=false;q("[data-bg-pick]").classList.remove("is-picking");q("[data-bg-pick]").textContent="Pick from image";
        q("[data-bg-pick]").insertAdjacentHTML("afterbegin","<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"m14 4 6 6M4 20l3.5-.8L19 7.7a2.1 2.1 0 0 0-3-3L4.5 16.2 4 20Z\"/><path d=\"m13 5 6 6\"/></svg>");
        updateColorUI(q('[data-bg-swatch="#ffffff"]'));setControls(false);say("Choose an image to begin.");
    };
    const loadFile=(file)=>{
        if(!file)return;
        if(!file.type.startsWith("image/")){say("Please choose an image file.",true);return;}
        if(sourceUrl)URL.revokeObjectURL(sourceUrl);window.clearTimeout(previewTimer);sourceFile=file;sourceUrl=URL.createObjectURL(file);const nextImage=new Image(),url=sourceUrl;
        nextImage.onload=()=>{
            if(url!==sourceUrl)return;image=nextImage;
            const scale=Math.min(1,maxPreviewSide/Math.max(image.naturalWidth,image.naturalHeight));originalCanvas.width=Math.max(1,Math.round(image.naturalWidth*scale));originalCanvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
            originalContext.clearRect(0,0,originalCanvas.width,originalCanvas.height);originalContext.drawImage(image,0,0,originalCanvas.width,originalCanvas.height);
            q("[data-bg-original-dimensions]").textContent=image.naturalWidth.toLocaleString()+" × "+image.naturalHeight.toLocaleString()+" px";
            root.querySelectorAll(".remove-bg-setting").forEach((setting)=>{setting.open=true;});
            q("[data-bg-previews]").hidden=false;dropzone.hidden=true;setControls(true);
            const pixels=image.naturalWidth*image.naturalHeight;
            if(pixels>maxExportPixels){say("Preview is ready, but this browser can export up to 16 megapixels. Use a smaller image to download.",true);downloadButton.disabled=true;exportReady=false;}
            else{say("Image ready. Choose a colour or click the background in the original preview.");processPreview();}
        };
        nextImage.onerror=()=>{if(url!==sourceUrl)return;URL.revokeObjectURL(url);sourceUrl="";sourceFile=null;image=null;dropzone.hidden=false;q("[data-bg-previews]").hidden=true;setControls(false);say("This image could not be opened by your browser.",true);};
        nextImage.src=sourceUrl;
    };
    fileInput.addEventListener("change",()=>loadFile(fileInput.files[0]));
    dropzone.addEventListener("dragover",(event)=>{event.preventDefault();dropzone.classList.add("is-dragging");});
    dropzone.addEventListener("dragleave",(event)=>{if(!dropzone.contains(event.relatedTarget))dropzone.classList.remove("is-dragging");});
    dropzone.addEventListener("drop",(event)=>{event.preventDefault();dropzone.classList.remove("is-dragging");loadFile(event.dataTransfer.files[0]);});
    root.querySelectorAll("[data-bg-swatch]").forEach((button)=>button.addEventListener("click",()=>{background=fromHex(button.dataset.bgSwatch);picking=false;q("[data-bg-pick]").classList.remove("is-picking");q("[data-bg-pick]").innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 4 6 6M4 20l3.5-.8L19 7.7a2.1 2.1 0 0 0-3-3L4.5 16.2 4 20Z"/><path d="m13 5 6 6"/></svg>Pick from image';updateColorUI(button);schedulePreview();}));
    q("[data-bg-custom]").addEventListener("input",(event)=>{background=fromHex(event.target.value);updateColorUI(null);schedulePreview();});
    q("[data-bg-pick]").addEventListener("click",()=>{if(!image)return;picking=!picking;q("[data-bg-pick]").classList.toggle("is-picking",picking);q("[data-bg-pick]").innerHTML=picking?'Click a background pixel…':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 4 6 6M4 20l3.5-.8L19 7.7a2.1 2.1 0 0 0-3-3L4.5 16.2 4 20Z"/><path d="m13 5 6 6"/></svg>Pick from image';say(picking?"Click the background colour in the original preview.":"Colour picker cancelled.");});
    originalCanvas.addEventListener("click",(event)=>{if(!image||!picking)return;const rect=originalCanvas.getBoundingClientRect(),scale=Math.min(rect.width/originalCanvas.width,rect.height/originalCanvas.height),drawWidth=originalCanvas.width*scale,drawHeight=originalCanvas.height*scale,left=(rect.width-drawWidth)/2,top=(rect.height-drawHeight)/2,localX=event.clientX-rect.left-left,localY=event.clientY-rect.top-top;if(localX<0||localY<0||localX>=drawWidth||localY>=drawHeight)return;const x=Math.floor(localX/scale),y=Math.floor(localY/scale),sample=originalContext.getImageData(x,y,1,1).data;background={r:sample[0],g:sample[1],b:sample[2]};picking=false;q("[data-bg-pick]").classList.remove("is-picking");q("[data-bg-pick]").innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 4 6 6M4 20l3.5-.8L19 7.7a2.1 2.1 0 0 0-3-3L4.5 16.2 4 20Z"/><path d="m13 5 6 6"/></svg>Pick from image';updateColorUI(null);schedulePreview();});
    toleranceInput.addEventListener("input",()=>{q("[data-tolerance-output]").textContent=toleranceInput.value;schedulePreview();});
    softnessInput.addEventListener("input",()=>{q("[data-softness-output]").textContent=softnessInput.value;schedulePreview();});
    newButton.addEventListener("click",()=>{fileInput.value="";fileInput.click();});
    downloadButton.addEventListener("click",async()=>{
        if(!image||!exportReady)return;
        if(image.naturalWidth*image.naturalHeight>maxExportPixels){say("This browser can export images up to 16 megapixels. Please use a smaller image.",true);return;}
        downloadButton.disabled=true;say("Preparing transparent PNG at original resolution…");
        const fullCanvas=document.createElement("canvas");fullCanvas.width=image.naturalWidth;fullCanvas.height=image.naturalHeight;
        try{
            const fullContext=fullCanvas.getContext("2d",{willReadFrequently:true});fullContext.drawImage(image,0,0);const source=fullContext.getImageData(0,0,fullCanvas.width,fullCanvas.height);fullContext.putImageData(removeConnectedBackground(source),0,0);
            const blob=await new Promise((resolve,reject)=>fullCanvas.toBlob((value)=>value?resolve(value):reject(new Error("PNG export failed. Try a smaller image.")),"image/png"));
            const stem=(sourceFile?.name||"image").replace(/\.[^.]+$/u,"").replace(/[^\p{L}\p{N}_-]+/gu,"-")||"image",url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=stem+"-no-background.png";document.body.append(link);link.click();link.remove();window.pixaToolAnalytics?.download();setTimeout(()=>URL.revokeObjectURL(url),1000);say("Transparent PNG downloaded at original image dimensions.");
        }catch(error){say(error.message||"Could not export the transparent PNG.",true);}
        finally{fullCanvas.width=fullCanvas.height=1;downloadButton.disabled=!exportReady;}
    });
    updateColorUI(q('[data-bg-swatch="#ffffff"]'));setControls(false);
})();
