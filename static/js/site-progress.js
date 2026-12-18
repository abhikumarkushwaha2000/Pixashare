(() => {
    const bar = document.querySelector("[data-pixa-progress]");
    if (!bar) return;
    const fill = bar.querySelector(".pixa-progress-fill");
    const progressLabel = bar.querySelector("[data-pixa-progress-label]");
    const tasks = new Map();
    const busyTargets = new WeakMap();
    const statusTargets = new WeakMap();
    let nextId = 0, showTimer = 0, hideTimer = 0, visible = false;
    let recentIntentUntil = 0, pendingAction = null, navigationTask = null;
    const revealDelay = 120, finishDelay = 190;
    const busyWords = /\b(?:loading|reading|uploading|downloading|processing|converting|encoding|decoding|rendering|exporting|saving|publishing|analy[sz]ing|generating|preparing|removing|extracting|compressing|resizing|creating|building|optimizing|fetching|cleaning|applying|working|waiting|receiving|checking)\b/i;

    function setProgressMode() {
        if (!tasks.size) return;
        const entries = [...tasks.values()];
        const determinate = entries.filter((task) => Number.isFinite(task.progress));
        if (determinate.length) {
            const average = determinate.reduce((sum, task) => sum + task.progress, 0) / determinate.length;
            const pending = determinate.length !== entries.length;
            const displayProgress = pending ? average * 0.9 : average;
            bar.dataset.mode = "determinate";
            if (pending) bar.dataset.pending = "true";
            else delete bar.dataset.pending;
            fill.style.width = `${Math.min(99, Math.max(2, displayProgress * 100))}%`;
            if (progressLabel) progressLabel.textContent = `${Math.round(displayProgress * 100)}%`;
            bar.setAttribute("aria-valuenow", String(Math.round(displayProgress * 100)));
            bar.setAttribute("aria-valuetext", `${Math.round(displayProgress * 100)}% complete${pending ? ", still working" : ""}`);
        } else {
            bar.dataset.mode = "indeterminate";
            delete bar.dataset.pending;
            fill.style.width = "34%";
            if (progressLabel) progressLabel.textContent = "Loading";
            bar.removeAttribute("aria-valuenow");
            bar.setAttribute("aria-valuetext", "Working");
        }
    }
    function reveal() {
        showTimer = 0;
        if (!tasks.size) return;
        window.clearTimeout(hideTimer); hideTimer = 0;
        visible = true; bar.hidden = false; bar.dataset.state = "active";
        setProgressMode();
    }
    function start(label = "Working") {
        const id = ++nextId;
        tasks.set(id, { label, progress: null });
        if (!visible && !showTimer) showTimer = window.setTimeout(reveal, revealDelay);
        else if (visible) { bar.dataset.state = "active"; setProgressMode(); }
        const update = (fraction) => {
            const task = tasks.get(id); if (!task) return;
            task.progress = Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : null;
            if (visible) setProgressMode();
        };
        const done = () => {
            if (!tasks.delete(id)) return;
            if (tasks.size) { if (visible) setProgressMode(); return; }
            if (showTimer) { window.clearTimeout(showTimer); showTimer = 0; }
            if (!visible) return;
            bar.dataset.state = "complete";
            bar.dataset.mode = "determinate";
            fill.style.width = "100%";
            if (progressLabel) progressLabel.textContent = "100%";
            bar.setAttribute("aria-valuenow", "100");
            bar.setAttribute("aria-valuetext", "Complete");
            hideTimer = window.setTimeout(() => {
                if (tasks.size) return reveal();
                visible = false; bar.hidden = true; bar.dataset.state = "active";
                bar.removeAttribute("aria-valuenow"); bar.setAttribute("aria-valuetext", "Working");
                fill.style.width = "0%"; hideTimer = 0;
                if (progressLabel) progressLabel.textContent = "Loading";
            }, finishDelay);
        };
        return { update, done };
    }
    function markIntent() { recentIntentUntil = Date.now() + 20000; }
    function isRecentIntent() { return Date.now() < recentIntentUntil; }
    function shouldTrackRequest(url) {
        if (!isRecentIntent()) return false;
        const value = String(url || "");
        return !/(?:analytics\/|tool-rankings\/|\/notifications\/updates)/i.test(value);
    }
    function requestUrl(input) {
        if (typeof input === "string") return input;
        return input?.url || "";
    }

    window.pixaProgress = {
        start,
        run(promise, label = "Working") {
            const task = start(label);
            return Promise.resolve(promise).finally(task.done);
        },
    };
    document.addEventListener("pixa:navigation-progress", (event) => {
        const progress = event.detail?.progress;
        if (navigationTask) navigationTask.update(Number.isFinite(progress) ? progress : Number.NaN);
    });

    // Track page transitions, forms and file selections without changing their default behavior.
    document.addEventListener("click", (event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const target = event.target instanceof Element ? event.target : null;
        const anchor = target?.closest("a[href]");
        if (anchor) {
            if (anchor.hasAttribute("download")) {
                markIntent();
                const task = start("Starting download");
                window.setTimeout(task.done, 480);
                return;
            }
            if (anchor.target || anchor.dataset.noSpa !== undefined) return;
            const url = new URL(anchor.href, window.location.href);
            if (url.origin !== location.origin || url.href === location.href || (url.pathname === location.pathname && url.search === location.search && !!url.hash)) return;
            markIntent();
            if (!navigationTask) navigationTask = start("Opening page");
            return;
        }
        const button = target?.closest("button,[role=button],input[type=submit],input[type=button]");
        if (!button || button.disabled || button.closest(".nav-tools-dropdown,.account-dropdown,[role=tablist]") || button.matches("[data-theme-toggle]")) return;
        markIntent();
        pendingAction = { element: button, expires: Date.now() + 15000 };
        watchAction(button);
    }, true);
    document.addEventListener("change", (event) => {
        const input = event.target;
        if (!(input instanceof HTMLInputElement) || input.type !== "file" || !input.files?.length) return;
        markIntent();
        const task = start("Reading selected file");
        const previewImages = document.querySelectorAll("img");
        const stopWhenPreviewAppears = (event) => {
            const image = event?.target;
            if (image && (!(image instanceof HTMLImageElement) || !/^(?:blob:|data:image\/)/i.test(image.currentSrc || image.src))) return;
            task.done();
            document.removeEventListener("load", stopWhenPreviewAppears, true);
            window.clearTimeout(fallback);
        };
        const fallback = window.setTimeout(() => {
            task.done(); document.removeEventListener("load", stopWhenPreviewAppears, true);
        }, 850);
        document.addEventListener("load", stopWhenPreviewAppears, true);
        // Avoid holding a preview task open when the page does not render an image.
        if (!previewImages.length) window.setTimeout(stopWhenPreviewAppears, 180);
    }, true);
    document.addEventListener("submit", (event) => {
        markIntent();
        const form = event.target;
        if (!(form instanceof HTMLFormElement)) return;
        const multipart = form.enctype === "multipart/form-data" || [...form.elements].some((control) => control instanceof HTMLInputElement && control.type === "file" && control.files?.length);
        if (!multipart && form.method.toLowerCase() === "get") return;
        const task = start(multipart ? "Uploading" : "Submitting");
        window.setTimeout(() => { if (event.defaultPrevented) task.done(); }, 0);
    }, true);
    document.addEventListener("pixashare:pagechange", () => {
        if (navigationTask) { navigationTask.done(); navigationTask = null; }
    });
    window.addEventListener("popstate", () => {
        markIntent(); if (!navigationTask) navigationTask = start("Opening page");
    });
    window.addEventListener("pagehide", () => { if (navigationTask) navigationTask.done(); });

    // Surface native file reads and browser image exports with real progress where available.
    if (window.FileReader) {
        ["readAsArrayBuffer", "readAsBinaryString", "readAsDataURL", "readAsText"].forEach((method) => {
            const original = FileReader.prototype[method]; if (!original) return;
            FileReader.prototype[method] = function (...args) {
                const task = isRecentIntent() ? start("Reading file") : null;
                if (task) {
                    this.addEventListener("progress", (event) => { if (event.lengthComputable && event.total) task.update(event.loaded / event.total); });
                    this.addEventListener("loadend", task.done, { once: true });
                }
                try { return original.apply(this, args); }
                catch (error) { task?.done(); throw error; }
            };
        });
    }
    const xhrSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (...args) {
        const task = shouldTrackRequest(this.responseURL || this._pixaRequestUrl) ? start("Network transfer") : null;
        if (task) {
            let uploadProgress = 0;
            this.upload?.addEventListener("progress", (event) => {
                if (!event.lengthComputable || !event.total) return;
                uploadProgress = event.loaded / event.total;
                task.update(uploadProgress * .85);
            });
            this.addEventListener("progress", (event) => {
                if (!event.lengthComputable || !event.total) return;
                task.update(uploadProgress ? .85 + (event.loaded / event.total) * .15 : event.loaded / event.total);
            });
            this.addEventListener("loadend", task.done, { once: true });
        }
        try { return xhrSend.apply(this, args); }
        catch (error) { task?.done(); throw error; }
    };
    const xhrOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url, ...args) {
        this._pixaRequestUrl = url;
        return xhrOpen.call(this, method, url, ...args);
    };
    const nativeFetch = window.fetch;
    window.fetch = function (...args) {
        const task = shouldTrackRequest(requestUrl(args[0])) ? start("Fetching data") : null;
        let promise;
        try { promise = nativeFetch.apply(this, args); }
        catch (error) { task?.done(); throw error; }
        return Promise.resolve(promise).finally(() => task?.done());
    };
    if (window.Response?.prototype) {
        ["arrayBuffer", "blob", "formData", "json", "text"].forEach((method) => {
            const original = Response.prototype[method]; if (!original) return;
            Response.prototype[method] = function (...args) {
                const task = shouldTrackRequest(this.url) ? start("Receiving data") : null;
                let result;
                try { result = original.apply(this, args); }
                catch (error) { task?.done(); throw error; }
                return Promise.resolve(result).finally(() => task?.done());
            };
        });
    }
    if (window.HTMLCanvasElement?.prototype.toBlob) {
        const nativeToBlob = HTMLCanvasElement.prototype.toBlob;
        HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
            const task = isRecentIntent() ? start("Preparing download") : null;
            try {
                return nativeToBlob.call(this, (blob) => {
                    try { callback?.(blob); } finally { task?.done(); }
                }, ...args);
            } catch (error) { task?.done(); throw error; }
        };
    }
    if (window.OffscreenCanvas?.prototype.convertToBlob) {
        const nativeConvert = OffscreenCanvas.prototype.convertToBlob;
        OffscreenCanvas.prototype.convertToBlob = function (...args) {
            const task = isRecentIntent() ? start("Preparing download") : null;
            let result;
            try { result = nativeConvert.apply(this, args); }
            catch (error) { task?.done(); throw error; }
            return Promise.resolve(result).finally(() => task?.done());
        };
    }
    if (window.HTMLImageElement?.prototype.decode) {
        const nativeDecode = HTMLImageElement.prototype.decode;
        HTMLImageElement.prototype.decode = function (...args) {
            const task = isRecentIntent() ? start("Decoding image") : null;
            let result;
            try { result = nativeDecode.apply(this, args); }
            catch (error) { task?.done(); throw error; }
            return Promise.resolve(result).finally(() => task?.done());
        };
    }
    if (window.createImageBitmap) {
        const nativeCreateImageBitmap = window.createImageBitmap.bind(window);
        window.createImageBitmap = function (...args) {
            const task = isRecentIntent() ? start("Preparing image") : null;
            let result;
            try { result = nativeCreateImageBitmap(...args); }
            catch (error) { task?.done(); throw error; }
            return Promise.resolve(result).finally(() => task?.done());
        };
    }

    // Detect tools that expose a busy control or a processing message instead of a native API.
    function inspectElement(element) {
        if (!(element instanceof Element)) return;
        const busyControl = element.closest("button,[role=button]");
        if (busyControl && pendingAction?.element === busyControl && pendingAction.expires > Date.now()) {
            const buttonText = busyControl.textContent || "";
            const isBusy = busyControl.disabled || busyControl.getAttribute("aria-busy") === "true" || busyWords.test(buttonText);
            const existing = busyTargets.get(busyControl);
            if (isBusy && !existing) {
                markIntent(); const task = start("Processing"); busyTargets.set(busyControl, task);
            } else if (!isBusy && existing) { existing.done(); busyTargets.delete(busyControl); }
        }
        const status = element.closest('[role="status"],[aria-live],[class*="message"],[class*="status"],[data-editor-status]');
        if (!status) return;
        const message = status.textContent || "";
        const existingStatus = statusTargets.get(status);
        if (busyWords.test(message) && isRecentIntent() && !existingStatus) statusTargets.set(status, start("Processing"));
        else if (!busyWords.test(message) && existingStatus) { existingStatus.done(); statusTargets.delete(status); }
    }
    const inspectMutations = (records) => {
        for (const record of records) {
            const element = record.target instanceof Element ? record.target : record.target.parentElement;
            if (element) inspectElement(element);
            record.addedNodes?.forEach((node) => { if (node instanceof Element) inspectElement(node); });
        }
    };
    const observer = new MutationObserver(inspectMutations);
    const actionObserver = new MutationObserver(inspectMutations);
    function observeStatusRegions() {
        observer.disconnect();
        document.querySelectorAll('[role="status"],[aria-live],[data-editor-status],[class*="-status"],[class*="-message"]').forEach((region) => {
            observer.observe(region, { attributes: true, attributeFilter: ["data-state", "aria-busy"], subtree: true, childList: true, characterData: true });
        });
    }
    function watchAction(button) {
        actionObserver.disconnect();
        actionObserver.observe(button, { attributes: true, attributeFilter: ["disabled", "aria-busy"], subtree: true, childList: true, characterData: true });
    }
    document.addEventListener("pixashare:pagechange", observeStatusRegions);
    observeStatusRegions();
    const navigatingObserver = new MutationObserver(() => {
        const isNavigating = document.body.dataset.navigating === "true";
        if (isNavigating && !navigationTask) navigationTask = start("Opening page");
        else if (!isNavigating && navigationTask) { navigationTask.done(); navigationTask = null; }
    });
    navigatingObserver.observe(document.body, { attributes: true, attributeFilter: ["data-navigating"] });
})();
