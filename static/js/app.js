function showToast(message){
    const toast = document.getElementById("app-toast");
    if(!toast) return;
    toast.textContent = message;
    toast.classList.add("toast-visible");
    window.clearTimeout(showToast.timeout);
    showToast.timeout = window.setTimeout(() => toast.classList.remove("toast-visible"), 2400);
}

function closeHeaderDropdowns(){
    document.querySelectorAll(".nav-tools-dropdown[open], .account-dropdown[open]").forEach((dropdown)=>{dropdown.open=false;});
}
document.addEventListener("click",(event)=>{
    const target=event.target;
    document.querySelectorAll(".nav-tools-dropdown[open], .account-dropdown[open]").forEach((dropdown)=>{
        if(target instanceof Node && !dropdown.contains(target)) dropdown.open=false;
    });
});
document.addEventListener("pixashare:pagechange",closeHeaderDropdowns);

const pendingCollectionNavigation = new WeakMap();
document.addEventListener("click", (event) => {
    if(event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const image = event.target instanceof Element ? event.target.closest("a > img.media") : null;
    const link = image?.closest("a[href]");
    const post = link?.closest("[data-collection-save-url]");
    if(!link || !post || link.dataset.collectionNavigation === "released") return;
    if(event.detail > 1){
        const pending = pendingCollectionNavigation.get(link);
        if(pending) window.clearTimeout(pending);
        pendingCollectionNavigation.delete(link);
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
    }
    if(event.detail === 1){
        event.preventDefault();
        event.stopImmediatePropagation();
        const pending = window.setTimeout(() => {
            pendingCollectionNavigation.delete(link);
            link.dataset.collectionNavigation = "released";
            link.click();
            delete link.dataset.collectionNavigation;
        }, 320);
        pendingCollectionNavigation.set(link, pending);
    }
}, true);

function collectionCsrfToken(){
    return document.querySelector('input[name="csrfmiddlewaretoken"]')?.value || "";
}

async function savePostToCollection(post){
    if(!post || post.dataset.collectionSaving === "true") return;
    post.dataset.collectionSaving = "true";
    try{
        const response = await fetch(post.dataset.collectionSaveUrl, {
            method: "POST",
            headers: {
                "X-Requested-With": "XMLHttpRequest",
                "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
                "X-CSRFToken": collectionCsrfToken(),
            },
            body: "action=save",
            credentials: "same-origin",
        });
        if(!response.ok) throw new Error("Unable to save this post");
        const data = await response.json();
        post.dataset.collectionSaved = String(data.saved);
        document.querySelectorAll("[data-collection-count]").forEach((count)=>count.textContent=data.collection_count);
        showToast(data.added ? "Saved to your collection." : "Already in your collection.");
    }catch{
        showToast("Could not save this post. Please try again.");
    }finally{
        delete post.dataset.collectionSaving;
    }
}

document.addEventListener("dblclick", (event) => {
    const media = event.target instanceof Element ? event.target.closest("img.media, video.media, img.viewer, video.viewer") : null;
    const post = media?.closest("[data-collection-save-url]");
    if(!post) return;
    event.preventDefault();
    event.stopPropagation();
    savePostToCollection(post);
});

document.addEventListener("submit", async (event) => {
    const form = event.target instanceof HTMLFormElement ? event.target.closest("[data-collection-remove]") : null;
    if(!form) return;
    event.preventDefault();
    const button = form.querySelector("button[type=submit]");
    if(button) button.disabled = true;
    try{
        const response = await fetch(form.action, {
            method: "POST",
            body: new FormData(form),
            headers: { "X-Requested-With": "XMLHttpRequest" },
            credentials: "same-origin",
        });
        if(!response.ok) throw new Error("Unable to remove saved post");
        const data = await response.json();
        if(!data.saved){
            form.closest(".collection-item")?.remove();
            document.querySelectorAll("[data-collection-count]").forEach((count)=>count.textContent=data.collection_count);
            const items = document.querySelector("[data-collection-items]");
            if(items && !items.querySelector(".collection-item")){
                const empty = document.createElement("div");
                empty.className = "collection-empty";
                empty.innerHTML = '<span aria-hidden="true">▧</span><strong>Your collection is empty</strong><p>Double-click any photo or video to save it for later.</p>';
                items.append(empty);
            }
            showToast("Removed from your collection.");
        }
    }catch{
        showToast("Could not remove this post. Please try again.");
        if(button) button.disabled = false;
    }
});

document.addEventListener("submit", async (event) => {
    const form = event.target.closest(".like-form");
    if(!form) return;
    event.preventDefault();
    const button = form.querySelector(".like-button");
    if(!button || button.disabled) return;

    button.disabled = true;
    try{
        const response = await fetch(form.action, {
            method: "POST",
            body: new FormData(form),
            headers: { "X-Requested-With": "XMLHttpRequest" },
            credentials: "same-origin",
        });
        if(!response.ok) throw new Error("Unable to update like");
        const data = await response.json();
        const label = data.liked ? "Unlike" : "Like";
        button.classList.toggle("is-liked", data.liked);
        button.setAttribute("aria-pressed", String(data.liked));
        button.setAttribute("aria-label", label);
        button.title = label;
        const counter = form.closest(".card, .panel")?.querySelector("[data-like-count]");
        if(counter) counter.textContent = data.count;
    }catch{
        showToast("Could not update the like. Please try again.");
    }finally{
        button.disabled = false;
    }
});

function shareText(menu){
    const title = menu.dataset.shareTitle || "A PixaShare post";
    const caption = menu.dataset.shareCaption || "";
    return `${title}${caption ? ` — ${caption}` : ""}\n${menu.dataset.shareUrl}`;
}

function setShareTargets(menu){
    const text = shareText(menu);
    const encoded = encodeURIComponent(text);
    const title = encodeURIComponent(menu.dataset.shareTitle || "A PixaShare post");
    const url = encodeURIComponent(menu.dataset.shareUrl);
    const shortText = encodeURIComponent(`${menu.dataset.shareTitle || "A PixaShare post"}${menu.dataset.shareCaption ? ` — ${menu.dataset.shareCaption}` : ""}`);
    const whatsapp = menu.querySelector('[data-share-target="whatsapp"]');
    const x = menu.querySelector('[data-share-target="x"]');
    const facebook = menu.querySelector('[data-share-target="facebook"]');
    const telegram = menu.querySelector('[data-share-target="telegram"]');
    const linkedin = menu.querySelector('[data-share-target="linkedin"]');
    const reddit = menu.querySelector('[data-share-target="reddit"]');
    const pinterest = menu.querySelector('[data-share-target="pinterest"]');
    const gmail = menu.querySelector('[data-share-target="gmail"]');
    const email = menu.querySelector('[data-share-target="email"]');
    if(whatsapp) whatsapp.href = `https://wa.me/?text=${encoded}`;
    if(x) x.href = `https://twitter.com/intent/tweet?text=${shortText}&url=${url}`;
    if(facebook) facebook.href = `https://www.facebook.com/sharer/sharer.php?u=${url}&quote=${shortText}`;
    if(telegram) telegram.href = `https://t.me/share/url?url=${url}&text=${shortText}`;
    if(linkedin) linkedin.href = `https://www.linkedin.com/sharing/share-offsite/?url=${url}`;
    if(reddit) reddit.href = `https://www.reddit.com/submit?url=${url}&title=${title}`;
    if(pinterest) pinterest.href = `https://www.pinterest.com/pin/create/button/?url=${url}&description=${shortText}`;
    if(gmail) gmail.href = `https://mail.google.com/mail/?view=cm&fs=1&su=${title}&body=${encoded}`;
    if(email) email.href = `mailto:?subject=${title}&body=${encoded}`;
}

function recordShare(menu){
    const form = menu.querySelector(".share-track-form");
    if(!form) return;
    const body = new FormData(form);
    fetch(form.action, {
        method: "POST",
        body,
        headers: { "X-Requested-With": "XMLHttpRequest" },
        credentials: "same-origin",
        keepalive: true,
    }).then(async (response) => {
        if(!response.ok) throw new Error("Unable to record share");
        const data = await response.json();
        const card = menu.closest(".card, .panel, .blog-card, .blog-article");
        const counter = card && card.querySelector("[data-share-count]");
        if(counter) counter.textContent = data.shares;
    }).catch(() => showToast("The link was shared, but the count could not be updated."));
}

const uploadDialog = document.getElementById("upload-dialog");
const quickUploadForm = uploadDialog && uploadDialog.querySelector(".quick-upload-form");
const uploadTypeDialog = document.getElementById("upload-type-dialog");

document.addEventListener("click", (event) => {
    if(event.target.closest("[data-upload-open]") && uploadTypeDialog){
        uploadTypeDialog.showModal();
    }
    if(event.target.closest("[data-upload-close]") && uploadDialog?.open){
        uploadDialog.close();
    }
    if(event.target.closest("[data-type-close]") && uploadTypeDialog?.open){
        uploadTypeDialog.close();
    }
    const kindChoice = event.target.closest("[data-upload-kind]");
    if(kindChoice && uploadTypeDialog && uploadDialog && quickUploadForm){
        const mediaInput = quickUploadForm.querySelector('input[name="media"]');
        const kindInput = quickUploadForm.querySelector('input[name="kind"]');
        const mediaLabel = quickUploadForm.querySelector("[data-media-label]");
    kindInput.value = "photo";
    mediaInput.accept = "image/*";
        mediaInput.value = "";
    mediaLabel.textContent = "Image";
        uploadTypeDialog.close();
        uploadDialog.showModal();
        uploadDialog.querySelector('input[name="title"]')?.focus();
    }
    const profileDialog = document.getElementById("profile-dialog");
    if(event.target.closest("[data-profile-open]") && profileDialog){
        profileDialog.showModal();
        profileDialog.querySelector('input[type="file"]')?.focus();
    }
    if(event.target.closest("[data-profile-close]") && profileDialog?.open){
        profileDialog.close();
    }
    const connectionsTrigger = event.target.closest("[data-connections-open]");
    if(connectionsTrigger){
        const dialog = document.getElementById(connectionsTrigger.dataset.connectionsOpen);
        if(dialog instanceof HTMLDialogElement) dialog.showModal();
    }
    const connectionsClose = event.target.closest("[data-connections-close]");
    if(connectionsClose){
        connectionsClose.closest("dialog")?.close();
    }
    const collectionDialog = document.getElementById("collection-dialog");
    if(event.target.closest("[data-collection-open]") && collectionDialog){
        collectionDialog.showModal();
    }
    if(event.target.closest("[data-collection-close]") && collectionDialog?.open){
        collectionDialog.close();
    }
    if(event.target === collectionDialog){
        collectionDialog.close();
    }
    if(event.target instanceof HTMLDialogElement && event.target.classList.contains("connections-dialog")){
        event.target.close();
    }
    if(event.target.closest("[data-notifications-open]")){
        document.getElementById("notification-dialog")?.showModal();
    }
    if(event.target.closest("[data-notifications-close]")){
        document.getElementById("notification-dialog")?.close();
    }
    if(event.target instanceof HTMLDialogElement && event.target.id === "notification-dialog"){
        event.target.close();
    }
});

if(uploadDialog){
    uploadDialog.addEventListener("click", (event) => {
        if(event.target === uploadDialog) uploadDialog.close();
    });
}

if(uploadTypeDialog){
    uploadTypeDialog.addEventListener("click", (event) => {
        if(event.target === uploadTypeDialog) uploadTypeDialog.close();
    });
}

function initializeProfileDialog(){
    const profileDialog = document.getElementById("profile-dialog");
    if(!profileDialog) return;
    if(profileDialog.hasAttribute("data-open-on-load")) profileDialog.showModal();
    profileDialog.addEventListener("click", (event) => {
        if(event.target === profileDialog) profileDialog.close();
    });
}
document.addEventListener("pixashare:pagechange", initializeProfileDialog);
initializeProfileDialog();

function sendUploadWithProgress(url, formData){
    return new Promise((resolve,reject)=>{
        const request=new XMLHttpRequest();
        request.open("POST",url,true);
        request.withCredentials=true;
        request.setRequestHeader("X-Requested-With","XMLHttpRequest");
        request.addEventListener("load",()=>{
            let data;
            try{data=JSON.parse(request.responseText);}catch{reject(new Error("The server returned an unreadable response."));return;}
            resolve({ok:request.status>=200&&request.status<300,json:()=>Promise.resolve(data)});
        },{once:true});
        request.addEventListener("error",()=>reject(new Error("Upload failed. Check your connection and try again.")),{once:true});
        request.addEventListener("abort",()=>reject(new Error("Upload was cancelled.")),{once:true});
        request.send(formData);
    });
}

if(quickUploadForm){
    quickUploadForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submit = quickUploadForm.querySelector(".upload-submit");
        const errors = quickUploadForm.querySelector("[data-upload-errors]");
        const label = submit.querySelector(".upload-submit-label");
        errors.hidden = true;
        errors.textContent = "";
        submit.disabled = true;
        submit.setAttribute("aria-busy", "true");
        if(label) label.textContent = "Publishing…";

        try{
            const response = await sendUploadWithProgress(quickUploadForm.action, new FormData(quickUploadForm));
            const data = await response.json();
            if(!response.ok || !data.ok){
                const messages = Object.values(data.errors || {}).flat().map((item) => item.message || String(item));
                errors.textContent = messages.join(" ") || "The post could not be uploaded. Please try again.";
                errors.hidden = false;
                return;
            }

            uploadDialog.close();
            quickUploadForm.reset();
            showToast(data.message || "Post uploaded.");
            if(window.location.pathname === "/explore/") window.location.reload();
        }catch{
            errors.textContent = "Upload failed. Check your connection and try again.";
            errors.hidden = false;
        }finally{
            submit.disabled = false;
            submit.removeAttribute("aria-busy");
            if(label) label.textContent = "Publish post";
        }
    });
}

document.addEventListener("toggle", (event) => {
    const menu = event.target;
    if(menu instanceof HTMLDetailsElement && menu.matches("[data-share-menu]") && menu.open) setShareTargets(menu);
}, true);

document.addEventListener("click", async (event) => {
    const control = event.target.closest("[data-share-target]");
    if(!control) return;
    const menu = control.closest("[data-share-menu]");
    if(!menu) return;

    const target = control.dataset.shareTarget;
    if(target === "copy"){
        event.preventDefault();
        try{
            await navigator.clipboard.writeText(menu.dataset.shareUrl);
            recordShare(menu);
            showToast("Post link copied to clipboard.");
        }catch{
            showToast("Clipboard access is unavailable in this browser.");
        }
    }else if(target === "more"){
        event.preventDefault();
        if(!navigator.share){
            showToast("Choose WhatsApp, Gmail or Email to share this post.");
            return;
        }
        try{
            await navigator.share({title: menu.dataset.shareTitle, text: menu.dataset.shareCaption, url: menu.dataset.shareUrl});
            recordShare(menu);
        }catch(error){
            if(error.name !== "AbortError") showToast("Could not open the share options.");
        }
    }else{
        recordShare(menu);
    }
});

async function refreshPostStats(){
    if(document.visibilityState === "hidden") return;
    const grid = document.querySelector(".grid.fixed-post-grid");
    if(!grid) return;
    const cards = [...grid.querySelectorAll("[data-stats-url]")]
        .filter((card) => {
            const bounds = card.getBoundingClientRect();
            return bounds.bottom >= 0 && bounds.top <= window.innerHeight;
        });
    await Promise.all(cards.map(async (card) => {
        try{
            const response = await fetch(card.dataset.statsUrl, {
                headers: { "X-Requested-With": "XMLHttpRequest" },
                credentials: "same-origin",
                cache: "no-store",
            });
            if(!response.ok) return;
            const stats = await response.json();
            const likes = card.querySelector("[data-like-count]");
            const views = card.querySelector("[data-view-count]");
            const shares = card.querySelector("[data-share-count]");
            if(likes) likes.textContent = stats.likes;
            if(views) views.textContent = stats.views;
            if(shares) shares.textContent = stats.shares;
        }catch{
            // Keep the server-rendered counts if a refresh is temporarily unavailable.
        }
    }));
}

window.addEventListener("pageshow", refreshPostStats);
window.setInterval(refreshPostStats, 30000);

let notificationPollTimer = null;
function initializeLiveNotifications(){
    if(notificationPollTimer){
        window.clearInterval(notificationPollTimer);
        notificationPollTimer = null;
    }
    const liveNotifications = document.querySelector("[data-notifications-live]");
    if(!liveNotifications) return;
    let latestId = Number(liveNotifications.dataset.latestId || 0);
    const notificationList = liveNotifications.querySelector("[data-notification-list]");
    const endpoint = liveNotifications.dataset.endpoint;
    const metricKeys = ["likes", "followers", "following", "comments", "posts", "views", "shares", "collections"];
    const seriesNames = {likes:"Likes",followers:"Followers",following:"Following",posts:"Posts",comments:"Comments",views:"Views",shares:"Shares",collections:"Collection saves"};
    const seriesColors = {likes:"#e11d48",followers:"#4f46e5",following:"#8b5cf6",posts:"#0ea5e9",comments:"#13a77a",views:"#f59e0b",shares:"#64748b",collections:"#d946ef"};
    let selectedPeriod = "7d";
    let pollInFlight = false;

    function refreshBadge(count){
        const link = document.querySelector(".nav-notifications");
        if(!link) return;
        let badge = link.querySelector("[data-unread-count]");
        if(!count){
            badge?.remove();
            return;
        }
        if(!badge){
            badge = document.createElement("span");
            badge.className = "nav-badge";
            badge.dataset.unreadCount = "";
            link.append(badge);
        }
        badge.textContent = count > 99 ? "99+" : String(count);
    }

    function refreshBarChart(payload){
        const chart = liveNotifications.querySelector("[data-activity-bars]");
        if(!chart) return;
        chart.replaceChildren();
        const labels = payload.labels || [];
        const series = payload.series || {};
        const count = labels.length;
        const maximum = Math.max(1, ...["likes","followers","comments","collections"].flatMap((key) => series[key] || []));
        chart.style.gridTemplateColumns = `repeat(${count}, minmax(22px, 1fr))`;
        labels.forEach((label, index) => {
            const day = document.createElement("div");
            day.className = "activity-day";
            const bars = document.createElement("div");
            bars.className = "activity-bars";
            for(const key of ["likes", "followers", "comments", "collections"]){
                const value = Number(series[key]?.[index] || 0);
                const bar = document.createElement("span");
                bar.className = `activity-bar bar-${key}`;
                bar.style.height = value ? `${Math.max(4, value / maximum * 100)}%` : "0%";
                bar.title = `${seriesNames[key]}: ${value} · ${label}`;
                bars.append(bar);
            }
            const time = document.createElement("time");
            time.textContent = label;
            day.append(bars, time);
            chart.append(day);
        });
    }

    function refreshLineChart(payload){
        const container = liveNotifications.querySelector("[data-activity-line]");
        if(!container) return;
        const labels = payload.labels || [];
        const series = payload.series || {};
        if(!labels.length){
            container.textContent = "No activity data for this period yet.";
            return;
        }
        const ns = "http://www.w3.org/2000/svg";
        const width = 900, height = 270, left = 40, right = 14, top = 14, bottom = 34;
        const plotWidth = width - left - right, plotHeight = height - top - bottom;
        const maximum = Math.max(1, ...Object.values(series).flat().map(Number));
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
        svg.setAttribute("preserveAspectRatio", "none");
        svg.setAttribute("aria-hidden", "true");
        const make = (tag, attrs, text) => {
            const node = document.createElementNS(ns, tag);
            Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, String(value)));
            if(text !== undefined) node.textContent = text;
            return node;
        };
        for(let line = 0; line <= 4; line++){
            const y = top + plotHeight * line / 4;
            svg.append(make("line", {x1:left,y1:y,x2:width-right,y2:y,class:"chart-grid-line"}));
            svg.append(make("text", {x:left-8,y:y+4,"text-anchor":"end",class:"chart-axis-label"}, String(Math.round(maximum * (4-line) / 4))));
        }
        const labelEvery = Math.max(1, Math.ceil(labels.length / 6));
        labels.forEach((label, index) => {
            if(index % labelEvery !== 0 && index !== labels.length - 1) return;
            const x = left + (labels.length === 1 ? 0 : index / (labels.length - 1) * plotWidth);
            svg.append(make("text", {x,y:height-8,"text-anchor":"middle",class:"chart-axis-label"}, label));
        });
        for(const [key, values] of Object.entries(series)){
            if(!seriesColors[key] || !Array.isArray(values)) continue;
            const coords = values.map((value, index) => {
                const x = left + (values.length === 1 ? 0 : index / (values.length - 1) * plotWidth);
                const y = top + plotHeight - Number(value || 0) / maximum * plotHeight;
                return [x, y];
            });
            const path = coords.map(([x,y], index) => `${index ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
            svg.append(make("path", {d:path,fill:"none",stroke:seriesColors[key],"stroke-width":"2.5","stroke-linecap":"round","stroke-linejoin":"round",class:"activity-series-line"}));
            coords.forEach(([x,y], index) => {
                const point = make("circle", {cx:x,cy:y,r:3.2,fill:seriesColors[key],class:"activity-series-point"});
                point.append(make("title", {}, `${seriesNames[key]}: ${values[index]} · ${labels[index]}`));
                svg.append(point);
            });
        }
        container.replaceChildren(svg);
    }

    function refreshCharts(payload){
        refreshLineChart(payload);
        refreshBarChart(payload);
        const titles = {"1m":"last minute","1h":"last hour","1d":"last 24 hours","7d":"last 7 days","1mo":"last 30 days"};
        const status = liveNotifications.querySelector("[data-chart-status]");
        if(status) status.textContent = `Refreshing every second · ${titles[selectedPeriod]}`;
    }

    function addNotification(item){
        if(!notificationList || notificationList.querySelector(`[data-notification-id="${item.id}"]`)) return;
        notificationList.querySelector("[data-notification-empty]")?.remove();
        const article = document.createElement("article");
        article.className = "notification notification-unread";
        article.dataset.notificationId = String(item.id);

        const avatarLink = document.createElement("a");
        avatarLink.className = "notification-avatar";
        avatarLink.href = item.profile_url;
        avatarLink.setAttribute("aria-label", `View @${item.username}'s profile`);
        if(item.avatar_url){
            const image = document.createElement("img");
            image.className = "avatar avatar-image";
            image.width = 32;
            image.height = 32;
            image.src = item.avatar_url;
            image.alt = "";
            avatarLink.append(image);
        }else{
            const initial = document.createElement("span");
            initial.className = "avatar avatar-placeholder";
            initial.setAttribute("aria-hidden", "true");
            initial.textContent = item.username.slice(0, 1).toUpperCase();
            avatarLink.append(initial);
        }

        const copy = document.createElement("div");
        copy.className = "notification-copy";
        const text = document.createElement("p");
        const actor = document.createElement("a");
        actor.className = "notification-actor";
        actor.href = item.profile_url;
        actor.textContent = `@${item.username}`;
        text.append(actor, document.createTextNode(` ${item.text}`));
        const time = document.createElement("time");
        time.className = "muted";
        time.dateTime = item.created_at;
        time.textContent = "just now";
        copy.append(text, time);
        const dot = document.createElement("span");
        dot.className = "unread-dot";
        dot.setAttribute("aria-label", "Unread");
        article.append(avatarLink, copy, dot);
        notificationList.prepend(article);
        while(notificationList.children.length > 50) notificationList.lastElementChild.remove();
        const recentCount=document.querySelector("[data-recent-count]");
        if(recentCount)recentCount.textContent=String(notificationList.querySelectorAll("[data-notification-id]").length);
    }

    async function pollNotifications(){
    if(pollInFlight || document.visibilityState === "hidden") return;
        pollInFlight = true;
        try{
            const response = await fetch(`${endpoint}?after=${latestId}&period=${selectedPeriod}`, {
                credentials: "same-origin",
                cache: "no-store",
                headers: { "X-Requested-With": "XMLHttpRequest" },
            });
            if(!response.ok) throw new Error("Activity refresh failed");
            const data = await response.json();
            (data.notifications || []).forEach(addNotification);
            latestId = Math.max(latestId, Number(data.latest_id || 0));
            liveNotifications.dataset.latestId = String(latestId);
            metricKeys.forEach((key) => {
                const metric = liveNotifications.querySelector(`[data-metric="${key}"]`);
                if(metric) metric.textContent = Number(data.totals?.[key] || 0).toLocaleString();
            });
            if(data.series) refreshCharts(data.series);
            refreshBadge(Number(data.unread_count || 0));
            const live = liveNotifications.querySelector("[data-live-status]");
            if(live){ live.classList.remove("is-offline"); live.setAttribute("title", `Updated ${new Date().toLocaleTimeString()}`); }
        }catch{
            const live = liveNotifications.querySelector("[data-live-status]");
            if(live) live.classList.add("is-offline");
        }finally{
            pollInFlight = false;
        }
    }

    liveNotifications.querySelectorAll("[data-activity-period]").forEach((button) => {
        button.addEventListener("click", () => {
            selectedPeriod = button.dataset.activityPeriod;
            liveNotifications.querySelectorAll("[data-activity-period]").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
            pollNotifications();
        });
    });
    pollNotifications();
    notificationPollTimer = window.setInterval(pollNotifications, 15000);
}
document.addEventListener("pixashare:pagechange", initializeLiveNotifications);
initializeLiveNotifications();

let recommendationResizeTimer;
function positionExploreRecommendations(){
    const exploreGrid = document.querySelector(".explore-post-grid");
    if(exploreGrid){
    const recommendations = exploreGrid.querySelector("[data-creator-recommendations]");
    const positionRecommendations = () => {
        if(!recommendations) return;
        const posts=[...exploreGrid.querySelectorAll(":scope > article.card")];
        if(!posts.length) return;
        const firstRowTop=posts[0].getBoundingClientRect().top;
        const columns=Math.max(1,posts.filter((post)=>Math.abs(post.getBoundingClientRect().top-firstRowTop)<2).length);
        const insertAfter=Math.min(posts.length,columns*2);
        posts[insertAfter-1].after(recommendations);
    };
        requestAnimationFrame(positionRecommendations);
    }
}
document.addEventListener("pixashare:pagechange", positionExploreRecommendations);
window.addEventListener("resize",()=>{
    window.clearTimeout(recommendationResizeTimer);
    recommendationResizeTimer=window.setTimeout(positionExploreRecommendations,100);
});
positionExploreRecommendations();
