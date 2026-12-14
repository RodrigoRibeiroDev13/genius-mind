// Configuração do Firebase (Compatible Mode)
const firebaseConfig = {
  apiKey: "AIzaSyAkgtZz9P_QDFqX2opRgmjTGCto7_8nW8g",
  authDomain: "genius-mind-40d98.firebaseapp.com",
  projectId: "genius-mind-40d98",
  storageBucket: "genius-mind-40d98.firebasestorage.app",
  messagingSenderId: "525115267508",
  appId: "1:525115267508:web:500d3561fa80bb206f7ae1",
  measurementId: "G-XT8Z62LL4N"
};

if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const auth = firebase.auth();
const db = firebase.firestore();
const storage = firebase.storage();

let nodes = [
    { id: 'node-root', text: 'Meu Mapa Estratégico', x: 5000, y: 5000, parent: null, color: '#FF5E00', width: 180, height: 60, fontSize: 14 }
];
let selectedNodeId = null;
let currentLoadedMapId = null; 
let scale = 1;
let panX = 0;
let panY = 0;
let isPanning = false;
let startX = 0;
let startY = 0;
let draggingNodeId = null;
let dragOffsetX = 0;
let dragOffsetY = 0;

let nodesLayer, connectionsLayer, canvasStage, canvasWrapper, zoomLabel, nodeToolbar, mapTitleInput, mapTitleTopInput, toastEl, advancedEditModal, modalEditableArea, fontValDisplay, boxValDisplay, livePreviewBox;

window.onload = () => {
    nodesLayer = document.getElementById('nodesLayer');
    connectionsLayer = document.getElementById('connectionsLayer');
    canvasStage = document.getElementById('canvasStage');
    canvasWrapper = document.getElementById('canvasWrapper');
    zoomLabel = document.getElementById('zoomLabel');
    nodeToolbar = document.getElementById('nodeToolbar');
    mapTitleInput = document.getElementById('mapTitle');
    mapTitleTopInput = document.getElementById('mapTitleTop');
    toastEl = document.getElementById('toast');
    advancedEditModal = document.getElementById('advancedEditModal');
    modalEditableArea = document.getElementById('modalEditableArea');
    fontValDisplay = document.getElementById('fontValDisplay');
    boxValDisplay = document.getElementById('boxValDisplay');
    livePreviewBox = document.getElementById('livePreviewBox');

    if (mapTitleInput && mapTitleTopInput) {
        mapTitleInput.oninput = (e) => { mapTitleTopInput.value = e.target.value; };
        mapTitleTopInput.oninput = (e) => { mapTitleInput.value = e.target.value; };
    }

    initAuth();
    initCanvasInteractions();
    initToolbarActions();
    initDownloadMenu();
    initAIAndFiles();
    initMyMapsModal();
    initAdvancedEditor();
    initTheme();
    initPresentationControls();
    loadMapFromURL();
    
    centerOnNode('node-root');
    render();
};

function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    setTimeout(() => toastEl.classList.add('hidden'), 3000);
}

// Arrasta somente a curva da conexão, sem iniciar o pan do quadro.
function startConnectionDrag(ev, node, initialOx, initialOy) {
    ev.preventDefault();
    ev.stopPropagation();
    isPanning = false;
    draggingNodeId = null;
    const startClientX = ev.clientX;
    const startClientY = ev.clientY;
    const startOx = initialOx || 0;
    const startOy = initialOy || 0;
    const move = e => {
        node.lineOffsetX = startOx + (e.clientX - startClientX) / scale;
        node.lineOffsetY = startOy + (e.clientY - startClientY) / scale;
        render();
    };
    const up = () => {
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
}

// Renderização Geral do Mapa
function render() {
    if (!nodesLayer || !connectionsLayer) return;
    nodesLayer.innerHTML = '';
    connectionsLayer.innerHTML = '';
    // O SVG não captura o arraste do fundo; somente linhas e alças recebem eventos.
    connectionsLayer.style.pointerEvents = 'none';

    // 1. Cria os elementos dos nós primeiro para medir a altura real de cada um
    const nodeElements = {};
    nodes.forEach(node => {
        const el = document.createElement('div');
        el.className = `map-node ${node.id === selectedNodeId ? 'selected' : ''}`;
        if (node.id === 'node-root') el.classList.add('root-node');
        el.id = node.id;
        el.style.left = `${node.x}px`;
        el.style.top = `${node.y}px`;
        el.style.width = `${node.width || 180}px`;
        el.style.minHeight = `${node.height || 60}px`;
        el.style.fontSize = `${node.fontSize || 14}px`;
        el.style.borderColor = node.color || '#334155';
        
        el.innerHTML = node.text;
        if (node.notes) { const note = document.createElement('div'); note.className='node-note-preview'; note.textContent=node.notes; el.appendChild(note); }
        if (node.attachments && node.attachments.length) { const media=document.createElement('div'); media.className='node-attachments'; node.attachments.forEach(a=>{ if(a.type && a.type.startsWith('image/')) { const im=document.createElement('img'); im.src=a.data || a.url; im.alt=a.name||'Anexo'; media.appendChild(im); } else { const link=document.createElement('a'); link.href=a.data || a.url; link.target='_blank'; link.rel='noopener'; link.textContent='📎 '+(a.name||'Abrir anexo'); media.appendChild(link); } }); el.appendChild(media); }
        el.addEventListener('mouseup', () => { const w=Math.round(el.getBoundingClientRect().width/scale), h=Math.round(el.getBoundingClientRect().height/scale); if(w>0 && h>0){node.width=Math.max(120,Math.min(700,w));node.height=Math.max(55,Math.min(600,h));} });

        el.addEventListener('click', (e) => {
            selectedNodeId = node.id;
            updateNodeToolbar();
            render();
            e.stopPropagation();
        });

        el.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            abrirEditorAvancado(node.id);
        });

        el.addEventListener('mousedown', (e) => {
            selectedNodeId = node.id;
            draggingNodeId = node.id;
            
            const stageRect = canvasStage.getBoundingClientRect();
            dragOffsetX = (e.clientX - stageRect.left) / scale - node.x;
            dragOffsetY = (e.clientY - stageRect.top) / scale - node.y;
            
            updateNodeToolbar();
            render();
            e.stopPropagation();
        });

        nodesLayer.appendChild(el);
        nodeElements[node.id] = el;
    });

    // 2. Desenha as conexões usando a altura real renderizada
    nodes.forEach(node => {
        if (node.parent) {
            const parent = nodes.find(n => n.id === node.parent);
            if (parent) {
                const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                
                const pEl = nodeElements[parent.id];
                const nEl = nodeElements[node.id];

                const pW = pEl ? pEl.offsetWidth : (parent.width || 180);
                const pH = pEl ? pEl.offsetHeight : (parent.height || 60);
                const nW = nEl ? nEl.offsetWidth : (node.width || 180);
                const nH = nEl ? nEl.offsetHeight : (node.height || 60);

                // Atualiza altura real no objeto para uso nas exportações
                parent.realHeight = pH;
                parent.realWidth = pW;
                node.realHeight = nH;
                node.realWidth = nW;

                const x1 = parent.x + (pW / 2);
                const y1 = parent.y + (pH / 2);
                const x2 = node.x + (nW / 2);
                const y2 = node.y + (nH / 2);

                const ox=node.lineOffsetX||0, oy=node.lineOffsetY||0;
                const curve = `M ${x1} ${y1} C ${x1 + 60 + ox} ${y1 + oy}, ${x2 - 60 + ox} ${y2 + oy}, ${x2} ${y2}`;
                
                line.setAttribute('d', curve);
                line.setAttribute('stroke', node.color || '#334155');
                line.setAttribute('stroke-width', '3.5');
                line.setAttribute('fill', 'none');
                line.style.pointerEvents = 'stroke';
                line.style.cursor = 'grab';
                line.addEventListener('mousedown', ev => startConnectionDrag(ev, node, ox, oy));
                connectionsLayer.appendChild(line);
                const handle=document.createElementNS('http://www.w3.org/2000/svg','circle');
                handle.setAttribute('class','connection-handle'); handle.setAttribute('cx',(x1+x2)/2+ox); handle.setAttribute('cy',(y1+y2)/2+oy); handle.setAttribute('r','7'); handle.setAttribute('fill','#FFA726'); handle.setAttribute('stroke','#fff'); handle.setAttribute('stroke-width','2'); handle.style.pointerEvents='all'; handle.style.cursor='move';
                handle.addEventListener('mousedown', ev => startConnectionDrag(ev, node, ox, oy));
                connectionsLayer.appendChild(handle);
            }
        } else {
            const rEl = nodeElements[node.id];
            if (rEl) {
                node.realHeight = rEl.offsetHeight;
                node.realWidth = rEl.offsetWidth;
            }
        }
    });

    updateNodeToolbar();
}

// Editor Avançado com Preview ao Vivo
let tempFontSize = 14;
let tempBoxWidth = 180;
let tempNodeNotes = '';
let tempAttachments = [];
let currentFolder = 'Geral';

function abrirEditorAvancado(nodeId) {
    const node = nodes.find(n => n.id === nodeId);
    if (!node || !advancedEditModal) return;

    selectedNodeId = nodeId;
    modalEditableArea.innerHTML = node.text;
    document.getElementById('nodeNotes').value = node.notes || '';
    tempNodeNotes = node.notes || '';
    tempAttachments = [...(node.attachments || [])];
    renderAttachmentPreview();
    tempFontSize = node.fontSize || 14;
    tempBoxWidth = node.width || 180;

    updateEditorUI();
    advancedEditModal.classList.remove('hidden');
    modalEditableArea.focus();
}

function updateEditorUI() {
    if (fontValDisplay) fontValDisplay.textContent = `${tempFontSize}px`;
    if (boxValDisplay) boxValDisplay.textContent = `${tempBoxWidth}px`;

    if (modalEditableArea) modalEditableArea.style.fontSize = `${tempFontSize}px`;

    if (livePreviewBox) {
        livePreviewBox.innerHTML = modalEditableArea.innerHTML || 'Pré-visualização';
        livePreviewBox.style.fontSize = `${tempFontSize}px`;
        livePreviewBox.style.width = `${Math.min(tempBoxWidth, 400)}px`;
    }
}

function initAdvancedEditor() {
    document.querySelectorAll('.fmt-btn').forEach(btn => {
        const cmd = btn.getAttribute('data-cmd');
        if (cmd) {
            btn.onclick = (e) => {
                e.preventDefault();
                document.execCommand(cmd, false, null);
                modalEditableArea.focus();
                updateEditorUI();
            };
        }
    });

    modalEditableArea.oninput = () => {
        updateEditorUI();
    };

    document.getElementById('btnFontPlus').onclick = () => {
        tempFontSize = Math.min(36, tempFontSize + 2);
        updateEditorUI();
    };
    document.getElementById('btnFontMinus').onclick = () => {
        tempFontSize = Math.max(10, tempFontSize - 2);
        updateEditorUI();
    };

    document.getElementById('btnBoxPlus').onclick = () => {
        tempBoxWidth = Math.min(500, tempBoxWidth + 20);
        updateEditorUI();
    };
    document.getElementById('btnBoxMinus').onclick = () => {
        tempBoxWidth = Math.max(120, tempBoxWidth - 20);
        updateEditorUI();
    };

    document.getElementById('btnEmoji').onclick = () => { const emoji=prompt('Escolha uma carinha para inserir:', '😊 😀 😂 ❤️ 👍 🤔 🚀 ⭐'); if(emoji){ modalEditableArea.focus(); document.execCommand('insertText',false,emoji); updateEditorUI(); } };
    document.getElementById('btnInsertLink').onclick = () => { const url=prompt('Cole o endereço do link (https://...)'); if(!url)return; if(!/^https?:\/\//i.test(url)){showToast('Use um endereço iniciado por http:// ou https://');return;} const label=prompt('Texto que aparecerá no tópico:','Abrir link')||url; modalEditableArea.focus(); document.execCommand('insertHTML',false,`<a href="${url.replace(/"/g,'&quot;')}" target="_blank" rel="noopener">${label.replace(/</g,'&lt;')}</a>`); updateEditorUI(); };
    document.getElementById('nodeAttachmentInput').onchange = async (e) => { for(const file of Array.from(e.target.files||[])){ if(file.size>8*1024*1024){showToast('Cada anexo deve ter até 8 MB.');continue;} const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);}); tempAttachments.push({name:file.name,type:file.type,data}); } renderAttachmentPreview(); e.target.value=''; };

    document.getElementById('btnSaveEdit').onclick = () => {
        if (!selectedNodeId) return;
        const node = nodes.find(n => n.id === selectedNodeId);
        if (node) {
            node.text = modalEditableArea.innerHTML.trim() || 'Sem título';
            node.fontSize = tempFontSize;
            node.width = tempBoxWidth;
            node.notes = document.getElementById('nodeNotes').value.trim();
            node.attachments = tempAttachments;
            render();
            showToast('Tópico atualizado com sucesso!');
        }
        advancedEditModal.classList.add('hidden');
    };

    document.getElementById('btnCancelEdit').onclick = () => {
        advancedEditModal.classList.add('hidden');
    };

    document.getElementById('closeEditModal').onclick = () => {
        advancedEditModal.classList.add('hidden');
    };
}

// Movimentação do Canvas
function initCanvasInteractions() {
    canvasWrapper.addEventListener('mousedown', (e) => {
        if (e.target === canvasWrapper || e.target === canvasStage || e.target === connectionsLayer) {
            isPanning = true;
            startX = e.clientX - panX;
            startY = e.clientY - panY;
            selectedNodeId = null;
            render();
        }
    });

    window.addEventListener('mousemove', (e) => {
        if (isPanning) {
            panX = e.clientX - startX;
            panY = e.clientY - startY;
            applyTransform();
        } else if (draggingNodeId) {
            const node = nodes.find(n => n.id === draggingNodeId);
            if (node) {
                const stageRect = canvasStage.getBoundingClientRect();
                node.x = (e.clientX - stageRect.left) / scale - dragOffsetX;
                node.y = (e.clientY - stageRect.top) / scale - dragOffsetY;
                render();
            }
        }
    });

    window.addEventListener('mouseup', () => {
        isPanning = false;
        draggingNodeId = null;
    });

    canvasWrapper.addEventListener('wheel', (e) => {
        e.preventDefault();
        const zoomFactor = 1.1;
        const oldScale = scale;
        if (e.deltaY < 0) {
            scale = Math.min(scale * zoomFactor, 2.5);
        } else {
            scale = Math.max(scale / zoomFactor, 0.3);
        }

        const rect = canvasWrapper.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        panX = mouseX - (mouseX - panX) * (scale / oldScale);
        panY = mouseY - (mouseY - panY) * (scale / oldScale);

        applyTransform();
        if (zoomLabel) zoomLabel.textContent = `${Math.round(scale * 100)}%`;
    }, { passive: false });

    document.getElementById('btnZoomIn').onclick = () => { scale = Math.min(scale * 1.2, 2.5); applyTransform(); zoomLabel.textContent = `${Math.round(scale * 100)}%`; };
    document.getElementById('btnZoomOut').onclick = () => { scale = Math.max(scale / 1.2, 0.3); applyTransform(); zoomLabel.textContent = `${Math.round(scale * 100)}%`; };
    document.getElementById('btnZoomReset').onclick = () => { scale = 1; applyTransform(); zoomLabel.textContent = '100%'; centerOnNode('node-root'); };
}

function applyTransform() {
    canvasStage.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
}

function centerOnNode(nodeId) {
    const node = nodes.find(n => n.id === nodeId);
    if (!node) return;
    const wrapperW = canvasWrapper.clientWidth || window.innerWidth;
    const wrapperH = canvasWrapper.clientHeight || window.innerHeight;
    panX = wrapperW / 2 - node.x;
    panY = wrapperH / 2 - node.y;
    applyTransform();
}

function updateNodeToolbar() {
    if (!selectedNodeId) {
        nodeToolbar.classList.add('hidden');
        return;
    }
    const node = nodes.find(n => n.id === selectedNodeId);
    if (!node) {
        nodeToolbar.classList.add('hidden');
        return;
    }
    const el = document.getElementById(node.id);
    if (el) {
        const rect = el.getBoundingClientRect();
        const wrapperRect = canvasWrapper.getBoundingClientRect();
        nodeToolbar.style.top = `${rect.top - wrapperRect.top - 55}px`;
        nodeToolbar.style.left = `${rect.left - wrapperRect.left + (rect.width / 2) - 130}px`;
        nodeToolbar.classList.remove('hidden');
    }
}

function initToolbarActions() {
    document.getElementById('btnEditNodeText').onclick = () => {
        if (selectedNodeId) {
            abrirEditorAvancado(selectedNodeId);
        }
    };

    document.getElementById('btnAddChild').onclick = () => {
        if (!selectedNodeId) return;
        const parent = nodes.find(n => n.id === selectedNodeId);
        const newId = 'node-' + Date.now();
        nodes.push({
            id: newId,
            text: 'Novo Subtópico',
            x: parent.x + 280,
            y: parent.y + (Math.random() * 120 - 60),
            parent: parent.id,
            color: parent.color,
            width: 180,
            height: 60,
            fontSize: 14
        });
        selectedNodeId = newId;
        render();
    };

    document.getElementById('btnAddSibling').onclick = () => {
        if (!selectedNodeId) return;
        const node = nodes.find(n => n.id === selectedNodeId);
        const newId = 'node-' + Date.now();
        nodes.push({
            id: newId,
            text: 'Novo Tópico',
            x: node.x,
            y: node.y + 110,
            parent: node.parent,
            color: node.color,
            width: 180,
            height: 60,
            fontSize: 14
        });
        selectedNodeId = newId;
        render();
    };

    document.getElementById('btnDeleteNode').onclick = () => {
        if (!selectedNodeId || selectedNodeId === 'node-root') {
            showToast('Não é possível excluir o nó raiz.');
            return;
        }
        nodes = nodes.filter(n => n.id !== selectedNodeId && n.parent !== selectedNodeId);
        selectedNodeId = null;
        nodeToolbar.classList.add('hidden');
        render();
    };

    document.querySelectorAll('.swatch').forEach(btn => {
        btn.onclick = () => {
            if (!selectedNodeId) return;
            const color = btn.getAttribute('data-color');
            const node = nodes.find(n => n.id === selectedNodeId);
            if (node) {
                node.color = color;
                render();
            }
        };
    });

    const customNodeColor = document.getElementById('customNodeColor');
    if (customNodeColor) {
        customNodeColor.addEventListener('input', () => {
            if (!selectedNodeId) return;
            const node = nodes.find(n => n.id === selectedNodeId);
            if (node) {
                node.color = customNodeColor.value;
                render();
            }
        });
    }

    document.getElementById('btnNewMap').onclick = () => {
        if (confirm('Criar um novo mapa apagará o atual não guardado. Continuar?')) {
            nodes = [{ id: 'node-root', text: 'Meu Mapa Estratégico', x: 5000, y: 5000, parent: null, color: '#FF5E00', width: 180, height: 60, fontSize: 14 }];
            if (mapTitleInput) mapTitleInput.value = 'Meu Mapa Estratégico';
            if (mapTitleTopInput) mapTitleTopInput.value = 'Meu Mapa Estratégico';
            currentLoadedMapId = null;
            selectedNodeId = null;
            centerOnNode('node-root');
            render();
        }
    };

    document.getElementById('btnAutoLayout').onclick = () => {
        const root = nodes.find(n => !n.parent);
        if (!root) return;
        root.x = 5000;
        root.y = 5000;
        
        const children = nodes.filter(n => n.parent === root.id);
        children.forEach((child, idx) => {
            child.x = root.x + 320;
            child.y = root.y + (idx - children.length / 2) * 140;
        });
        render();
        showToast('Mapa auto-organizado!');
    };

    document.getElementById('btnSave').onclick = async () => {
        const user = auth.currentUser;
        if (!user) {
            showToast('Faça login para salvar na nuvem.');
            document.getElementById('authModal').classList.remove('hidden');
            return;
        }
        try {
            const currentTitle = (mapTitleInput ? mapTitleInput.value : 'Meu Mapa Estratégico').trim();
            
            const querySnapshot = await db.collection('maps')
                .where('owner', '==', user.uid)
                .where('title', '==', currentTitle)
                .get();

            let targetMapId = currentLoadedMapId;

            if (!querySnapshot.empty) {
                const existingDoc = querySnapshot.docs[0];
                if (!targetMapId || targetMapId !== existingDoc.id) {
                    const desejaSobrescrever = confirm(`Já existe um mapa com o nome "${currentTitle}". Deseja sobrescrever/atualizar o mapa existente?`);
                    if (!desejaSobrescrever) {
                        showToast('Salvamento cancelado.');
                        return;
                    }
                    targetMapId = existingDoc.id;
                }
            }

            const isNewMap = !targetMapId;
            if (!targetMapId) {
                targetMapId = 'map_' + Date.now();
            }

            const cloudNodes = await uploadNodeAttachments(user.uid, targetMapId);
            const mapPayload = {
                title: currentTitle,
                folder: (document.getElementById('saveFolderSelect')?.value || currentFolder || 'Geral'),
                nodes: cloudNodes,
                owner: user.uid,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            };
            if (isNewMap) mapPayload.createdAt = firebase.firestore.FieldValue.serverTimestamp();
            await db.collection('maps').doc(targetMapId).set(mapPayload, { merge: true });

            currentLoadedMapId = targetMapId;
            showToast('Mapa salvo com sucesso!');
        } catch (err) {
            showToast('Erro ao salvar: ' + err.message);
        }
    };

    document.getElementById('btnShare').onclick = async () => {
        const mapId = currentLoadedMapId || ('map_' + Date.now());
        const currentTitle = mapTitleInput ? mapTitleInput.value : 'Meu Mapa Estratégico';
        const shareUser = auth.currentUser;
        const cloudNodes = shareUser ? await uploadNodeAttachments(shareUser.uid, mapId) : nodes;
        await db.collection('maps').doc(mapId).set({
            title: currentTitle,
            folder: currentFolder || 'Geral',
            nodes: cloudNodes,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        currentLoadedMapId = mapId;
        const shareUrl = `${window.location.origin}${window.location.pathname}?map=${mapId}`;
        document.getElementById('shareLinkInput').value = shareUrl;
        document.getElementById('shareModal').classList.remove('hidden');
    };

    document.getElementById('closeShareModal').onclick = () => document.getElementById('shareModal').classList.add('hidden');
    document.getElementById('btnCopyLink').onclick = () => {
        navigator.clipboard.writeText(document.getElementById('shareLinkInput').value);
        showToast('Link copiado!');
    };
}

function initMyMapsModal() {
    const modal = document.getElementById('myMapsModal');
    const btn = document.getElementById('btnMyMaps');
    const closeBtn = document.getElementById('closeMyMapsModal');
    const listContainer = document.getElementById('savedMapsList');
    const folderFilter = document.getElementById('folderFilter');
    const saveFolderSelect = document.getElementById('saveFolderSelect');
    const createBtn = document.getElementById('btnCreateFolder');
    const renameFolderBtn = document.getElementById('btnRenameFolder');
    const deleteFolderBtn = document.getElementById('btnDeleteFolder');
    const createRow = document.getElementById('folderCreateRow');
    const folderNameInput = document.getElementById('folderNameInput');
    const confirmFolderBtn = document.getElementById('btnConfirmFolder');
    const cancelFolderBtn = document.getElementById('btnCancelFolder');
    const searchInput = document.getElementById('mapSearchInput');
    const sortSelect = document.getElementById('mapSortSelect');
    const favoritesOnly = document.getElementById('favoritesOnly');
    let cachedMaps = [], cachedFolders = [];

    const showCreateRow = show => {
        createRow.classList.toggle('hidden', !show);
        if (show) { folderNameInput.value = ''; folderNameInput.focus(); }
    };
    const folderPath = data => data.path || data.name || 'Geral';
    const folderParent = path => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : 'Geral';
    const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

    async function loadSavedMaps(preferredFolder = null) {
        const user = auth.currentUser;
        if (!user) {
            showToast('Faça login para acessar suas pastas e mapas.');
            document.getElementById('authModal').classList.remove('hidden');
            return;
        }
        listContainer.innerHTML = '<p class="empty-maps-message">Carregando mapas...</p>';
        try {
            const [mapsSnapshot, foldersSnapshot] = await Promise.all([
                db.collection('maps').where('owner', '==', user.uid).get(),
                db.collection('folders').where('owner', '==', user.uid).get()
            ]);
            cachedMaps = mapsSnapshot.docs.map(doc => ({id:doc.id, ...doc.data()}));
            cachedFolders = foldersSnapshot.docs.map(doc => ({id:doc.id, ...doc.data(), path:folderPath(doc.data())}));
            const folderNames = new Set(['Geral']);
            cachedFolders.forEach(f => folderNames.add(f.path));
            cachedMaps.forEach(m => folderNames.add(m.folder || 'Geral'));
            const selected = preferredFolder || folderFilter.value || 'all';
            const sortedFolders = [...folderNames].sort((a,b) => a.localeCompare(b, 'pt-BR'));
            folderFilter.innerHTML = '<option value="all">Todas as pastas</option>';
            if (saveFolderSelect) saveFolderSelect.innerHTML = '';
            sortedFolders.forEach(path => {
                const option = document.createElement('option');
                option.value = path;
                option.textContent = path === 'Geral' ? '📁 Geral' : '📁 ' + path.replaceAll('/', ' › ');
                folderFilter.appendChild(option);
                if (saveFolderSelect) { const saveOption=document.createElement('option'); saveOption.value=path; saveOption.textContent=path.replaceAll('/',' › '); saveFolderSelect.appendChild(saveOption); }
            });
            if (saveFolderSelect) saveFolderSelect.value = sortedFolders.includes(currentFolder) ? currentFolder : 'Geral';
            folderFilter.value = sortedFolders.includes(selected) ? selected : 'all';
            renderSavedMaps();
        } catch (err) {
            console.error('Erro ao carregar pastas/mapas:', err);
            listContainer.innerHTML = '<p class="empty-maps-message error">Não foi possível carregar. Confira sua conexão e as regras do Firestore.</p>';
            showToast('Erro ao carregar: ' + err.message);
        }
    }

    function renderSavedMaps() {
        const query = (searchInput.value || '').trim().toLocaleLowerCase('pt-BR');
        const sort = sortSelect.value;
        let maps = cachedMaps.filter(m => {
            const inFolder = folderFilter.value === 'all' || (m.folder || 'Geral') === folderFilter.value;
            const matches = (m.title || 'Sem título').toLocaleLowerCase('pt-BR').includes(query);
            return inFolder && matches && (!favoritesOnly.checked || m.favorite === true);
        });
        const millis = value => value?.toMillis ? value.toMillis() : (value?.seconds ? value.seconds*1000 : (value ? new Date(value).getTime() : 0));
        maps.sort((a,b) => {
            if (sort.startsWith('name')) return sort.endsWith('asc') ? (a.title||'').localeCompare(b.title||'', 'pt-BR') : (b.title||'').localeCompare(a.title||'', 'pt-BR');
            const key = sort.startsWith('created') ? 'createdAt' : 'updatedAt';
            const diff = millis(a[key]) - millis(b[key]);
            return sort.endsWith('asc') ? diff : -diff;
        });
        listContainer.innerHTML = '';
        if (!maps.length) {
            listContainer.innerHTML = `<p class="empty-maps-message">${query ? 'Nenhum mapa corresponde à pesquisa.' : favoritesOnly.checked ? 'Você ainda não favoritou nenhum mapa.' : 'Nenhum mapa nesta pasta.'}</p>`;
            return;
        }
        maps.forEach(data => {
            const mapId = data.id;
            const item = document.createElement('div'); item.className = 'saved-map-item';
            const main = document.createElement('div'); main.className = 'saved-map-main';
            const title = document.createElement('button'); title.type='button'; title.className='saved-map-title'; title.textContent=data.title||'Sem título';
            title.onclick = () => {
                nodes = data.nodes || nodes; currentLoadedMapId = mapId; currentFolder = data.folder || 'Geral';
                const select = document.getElementById('saveFolderSelect');
                if (select && [...select.options].some(o=>o.value===currentFolder)) select.value=currentFolder;
                if (mapTitleInput) mapTitleInput.value=data.title||'Meu Mapa';
                if (mapTitleTopInput) mapTitleTopInput.value=data.title||'Meu Mapa';
                centerOnNode('node-root'); render(); modal.classList.add('hidden'); showToast('Mapa carregado!');
            };
            const folderTag=document.createElement('small'); folderTag.className='saved-map-folder-tag'; folderTag.textContent='📁 '+(data.folder||'Geral').replaceAll('/',' › ');
            main.append(title,folderTag);
            const actions=document.createElement('div'); actions.className='saved-map-actions';
            const favorite=document.createElement('button'); favorite.type='button'; favorite.className='btn btn-outline favorite-btn'+(data.favorite?' is-favorite':''); favorite.textContent=data.favorite?'★ Favorito':'☆ Favoritar'; favorite.title='Alternar favorito';
            favorite.onclick=async()=>{try{await db.collection('maps').doc(mapId).update({favorite:!data.favorite});data.favorite=!data.favorite;renderSavedMaps();}catch(e){showToast('Erro ao favoritar: '+e.message);}};
            const move=document.createElement('select'); move.className='map-move-select'; move.title='Mover para outra pasta';
            [...new Set(['Geral',...cachedFolders.map(f=>f.path),...cachedMaps.map(m=>m.folder||'Geral')])].sort((a,b)=>a.localeCompare(b,'pt-BR')).forEach(path=>{const o=document.createElement('option');o.value=path;o.textContent='Mover: '+path.replaceAll('/',' › ');move.appendChild(o);});
            move.value=data.folder||'Geral';
            move.onchange=async()=>{try{await db.collection('maps').doc(mapId).update({folder:move.value,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});data.folder=move.value;showToast('Mapa movido para '+move.value);await loadSavedMaps();}catch(e){showToast('Erro ao mover mapa: '+e.message);}};
            const rename=document.createElement('button');rename.type='button';rename.className='btn btn-outline';rename.textContent='✏️ Renomear';
            rename.onclick=async()=>{const name=prompt('Novo nome para o mapa:',data.title||'');if(name&&name.trim()){try{await db.collection('maps').doc(mapId).update({title:name.trim(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()});showToast('Mapa renomeado!');await loadSavedMaps();}catch(e){showToast('Erro ao renomear: '+e.message);}}};
            const open=document.createElement('button');open.type='button';open.className='btn btn-primary';open.textContent='Abrir';open.onclick=title.onclick;
            const del=document.createElement('button');del.type='button';del.className='btn btn-outline danger';del.textContent='🗑️';del.title='Excluir mapa';
            del.onclick=async()=>{if(confirm(`Deseja excluir o mapa "${data.title||'Sem título'}"?`)){try{await db.collection('maps').doc(mapId).delete();if(currentLoadedMapId===mapId)currentLoadedMapId=null;showToast('Mapa excluído!');await loadSavedMaps();}catch(e){showToast('Erro ao excluir: '+e.message);}}};
            actions.append(favorite,move,open,rename,del); item.append(main,actions); listContainer.appendChild(item);
        });
    }

    createBtn.onclick = () => {
        if (!auth.currentUser) { showToast('Faça login para criar pastas.'); document.getElementById('authModal').classList.remove('hidden'); return; }
        const base = folderFilter.value !== 'all' ? folderFilter.value : 'Geral';
        showCreateRow(true);
        folderNameInput.placeholder = base === 'Geral' ? 'Nome da nova pasta' : `Subpasta dentro de ${base.replaceAll('/',' › ')}`;
        createRow.dataset.parent = base;
    };
    cancelFolderBtn.onclick = () => showCreateRow(false);
    confirmFolderBtn.onclick = async () => {
        const user=auth.currentUser, name=folderNameInput.value.trim().replace(/\s+/g,' '), parent=createRow.dataset.parent||'Geral';
        if(!user){showToast('Faça login para criar pastas.');return;}
        if(!name){showToast('Digite um nome para a pasta.');folderNameInput.focus();return;}
        if(name.includes('/')){showToast('Use um nome sem barras.');return;}
        const path=parent==='Geral'?name:`${parent}/${name}`;
        if(path.toLocaleLowerCase('pt-BR')==='geral'){showToast('A pasta Geral já existe.');return;}
        confirmFolderBtn.disabled=true;
        try{
            if(cachedFolders.some(f=>f.path.toLocaleLowerCase('pt-BR')===path.toLocaleLowerCase('pt-BR'))){showToast('Já existe uma pasta com esse nome neste local.');return;}
            await db.collection('folders').add({owner:user.uid,name:path,path,parent,createdAt:firebase.firestore.FieldValue.serverTimestamp()});
            currentFolder=path;showCreateRow(false);showToast(parent==='Geral'?'Pasta criada!':'Subpasta criada!');await loadSavedMaps(path);
        }catch(e){showToast('Não foi possível criar a pasta: '+e.message);}finally{confirmFolderBtn.disabled=false;}
    };
    renameFolderBtn.onclick=async()=>{
        const old=folderFilter.value;if(old==='all'||old==='Geral'){showToast('Selecione uma pasta para renomear.');return;}
        const next=prompt('Novo nome para a pasta:',old.split('/').pop());if(!next||!next.trim())return;
        const newName=next.trim().replace(/\s+/g,' ');if(newName.includes('/')){showToast('Use um nome sem barras.');return;}
        const parent=folderParent(old), updated=parent==='Geral'?newName:`${parent}/${newName}`;
        if(cachedFolders.some(f=>f.path.toLowerCase()===updated.toLowerCase()&&f.path!==old)){showToast('Já existe uma pasta com esse nome.');return;}
        try{
            const batch=db.batch();
            cachedFolders.filter(f=>f.path===old||f.path.startsWith(old+'/')).forEach(f=>{const suffix=f.path.slice(old.length);batch.update(db.collection('folders').doc(f.id),{name:updated+suffix,path:updated+suffix,parent:folderParent(updated+suffix)});});
            cachedMaps.filter(m=>m.folder===old||String(m.folder||'').startsWith(old+'/')).forEach(m=>batch.update(db.collection('maps').doc(m.id),{folder:updated+String(m.folder||'').slice(old.length)}));
            await batch.commit();showToast('Pasta renomeada!');await loadSavedMaps(updated);
        }catch(e){showToast('Erro ao renomear pasta: '+e.message);}
    };
    deleteFolderBtn.onclick=async()=>{
        const path=folderFilter.value;if(path==='all'||path==='Geral'){showToast('Selecione uma pasta para excluir.');return;}
        if(!confirm(`Excluir a pasta "${path}"? Os mapas serão movidos para a pasta superior e subpastas serão reorganizadas.`))return;
        const parent=folderParent(path);
        try{
            const batch=db.batch();
            cachedFolders.filter(f=>f.path===path||f.path.startsWith(path+'/')).forEach(f=>batch.delete(db.collection('folders').doc(f.id)));
            cachedMaps.filter(m=>m.folder===path||String(m.folder||'').startsWith(path+'/')).forEach(m=>{const suffix=String(m.folder||'').slice(path.length);const destination=suffix?(parent==='Geral'?suffix.slice(1):parent+suffix):parent;batch.update(db.collection('maps').doc(m.id),{folder:destination});});
            await batch.commit();showToast('Pasta excluída. Mapas preservados.');await loadSavedMaps(parent);
        }catch(e){showToast('Erro ao excluir pasta: '+e.message);}
    };
    folderNameInput.onkeydown=e=>{if(e.key==='Enter')confirmFolderBtn.click();if(e.key==='Escape')showCreateRow(false);};
    folderFilter.onchange=()=>loadSavedMaps(folderFilter.value);
    searchInput.oninput=renderSavedMaps;sortSelect.onchange=renderSavedMaps;favoritesOnly.onchange=renderSavedMaps;
    btn.onclick=async()=>{modal.classList.remove('hidden');await loadSavedMaps();};
    closeBtn.onclick=()=>modal.classList.add('hidden');
}


function initPresentationControls() {
    const overlay=document.getElementById('presentationOverlay'), content=document.getElementById('presentationContent'), counter=document.getElementById('presentationCounter');
    let slides=[], index=0;
    const paint=()=>{if(!slides.length)return;const n=slides[index];content.innerHTML='';const card=document.createElement('div');card.className='presentation-slide-node';card.style.borderColor=n.color||'#FF5E00';const heading=document.createElement('h2');heading.textContent=String(n.text||'').replace(/<[^>]*>/g,' ').trim();card.appendChild(heading);if(n.notes){const note=document.createElement('p');note.textContent=n.notes;card.appendChild(note);}content.appendChild(card);counter.textContent=`${index+1} / ${slides.length}`;document.getElementById('presentationPrev').disabled=index===0;document.getElementById('presentationNext').textContent=index===slides.length-1?'Concluir ✓':'Próximo →';};
    const close=()=>{overlay.classList.add('hidden');document.body.classList.remove('presentation-active');};
    document.getElementById('btnPresentation').onclick=()=>{slides=[...nodes].sort((a,b)=>a.id==='node-root'?-1:b.id==='node-root'?1:(a.y-b.y||a.x-b.x));if(!slides.length)return;index=0;overlay.classList.remove('hidden');document.body.classList.add('presentation-active');paint();};
    document.getElementById('presentationClose').onclick=close;
    document.getElementById('presentationPrev').onclick=()=>{index=Math.max(0,index-1);paint();};
    document.getElementById('presentationNext').onclick=()=>{if(index<slides.length-1){index++;paint();}else close();};
    document.addEventListener('keydown',e=>{if(overlay.classList.contains('hidden'))return;if(e.key==='Escape')close();if(e.key==='ArrowRight'){index=Math.min(slides.length-1,index+1);paint();}if(e.key==='ArrowLeft'){index=Math.max(0,index-1);paint();}});
    document.getElementById('btnFullscreen').onclick=async()=>{
        const target=document.getElementById('canvasWrapper');
        try{if(!document.fullscreenElement){await target.requestFullscreen();}else{await document.exitFullscreen();}}
        catch(e){target.classList.toggle('canvas-fullscreen-fallback');showToast('Tela cheia alternada.');}
    };
    document.addEventListener('fullscreenchange',()=>{const b=document.getElementById('btnFullscreen');if(b)b.textContent=document.fullscreenElement?'⤢ Sair da tela cheia':'⛶ Tela cheia';});
}

async function loadMapFromURL() {
    const params = new URLSearchParams(window.location.search);
    const mapId = params.get('map');
    if (mapId) {
        try {
            const doc = await db.collection('maps').doc(mapId).get();
            if (doc.exists) {
                const data = doc.data();
                nodes = data.nodes || nodes;
                currentLoadedMapId = mapId;
                if (mapTitleInput) mapTitleInput.value = data.title || 'Mapa Partilhado';
                if (mapTitleTopInput) mapTitleTopInput.value = data.title || 'Mapa Partilhado';
                centerOnNode('node-root');
                render();
                showToast('Mapa carregado com sucesso!');
            }
        } catch (e) {
            console.error(e);
        }
    }
}

// =========================================================================
// SISTEMA DE EXPORTAÇÃO CORRIGIDO (SVG COM FOREIGNOBJECT, PNG, PDF E WORD)
// =========================================================================

// Gera um SVG vetorial completo com quebra de linha real, altura dinâmica e conexões
function buildMapSVGData() {
    render(); // Garante que realWidth e realHeight estão atualizados

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodes.forEach(n => {
        const w = n.realWidth || n.width || 180;
        const h = n.realHeight || n.height || 60;
        if (n.x < minX) minX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.x + w > maxX) maxX = n.x + w;
        if (n.y + h > maxY) maxY = n.y + h;
    });

    if (!isFinite(minX)) {
        minX = 4900; minY = 4900; maxX = 5300; maxY = 5200;
    }

    const padding = 60;
    minX -= padding;
    minY -= padding;
    maxX += padding;
    maxY += padding;

    const width = Math.ceil(maxX - minX);
    const height = Math.ceil(maxY - minY);

    // Monta cada nó usando foreignObject para preservar quebra de linha, negrito, itálico e tamanho exato
    const connectionsClone = connectionsLayer.cloneNode(true);
    connectionsClone.querySelectorAll('.connection-handle').forEach(el => el.remove());
    const connectionsMarkup = connectionsClone.innerHTML;

    const nodesMarkup = nodes.map(n => {
        const w = n.realWidth || n.width || 180;
        const h = n.realHeight || n.height || 60;
        const isRoot = n.id === 'node-root';
        const bg = isRoot ? 'linear-gradient(135deg, #FF8C00, #FF5500)' : '#1E293B';
        const borderColor = n.color || '#334155';
        const fontSize = n.fontSize || 14;

        // Converte quebras e garante fechamento XHTML válido dentro do foreignObject
        const safeHTML = n.text
            .replace(/<br\s*\/?>/gi, '<br/>')
            .replace(/&nbsp;/g, ' ');

        return `
        <foreignObject x="${n.x}" y="${n.y}" width="${w}" height="${h}">
            <div xmlns="http://www.w3.org/1999/xhtml" style="
                box-sizing: border-box;
                width: ${w}px;
                min-height: ${h}px;
                padding: 14px 16px;
                background: ${bg};
                border: 2px solid ${borderColor};
                border-radius: 12px;
                color: #FFFFFF;
                font-family: Arial, Helvetica, sans-serif;
                font-size: ${fontSize}px;
                font-weight: 600;
                line-height: 1.35;
                word-wrap: break-word;
                overflow-wrap: break-word;
            ">${safeHTML}</div>
        </foreignObject>`;
    }).join('');

    const svgString = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}">
    <rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="#0F172A"/>
    <g>${connectionsMarkup}</g>
    <g>${nodesMarkup}</g>
</svg>`;

    return { svgString, width, height };
}

// Converte o SVG gerado diretamente para um Canvas HTML5 nítido (sem limite de 10000px)
function renderSVGToCanvas(svgString, width, height) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        // Usa encodeURIComponent para evitar qualquer erro de caracteres UTF-8/acentos
        const svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);

        img.onload = () => {
            // Limita o fator de escala para nunca ultrapassar 4096px e evitar corrupção de memória
            const maxDim = Math.max(width, height);
            const pixelRatio = Math.min(2, 4096 / maxDim);
            const safeRatio = Math.max(0.1, pixelRatio);

            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(width * safeRatio);
            canvas.height = Math.ceil(height * safeRatio);

            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#0F172A';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.scale(safeRatio, safeRatio);
            ctx.drawImage(img, 0, 0, width, height);

            resolve(canvas);
        };

        img.onerror = (err) => {
            reject(new Error('Falha ao converter o mapa para imagem.'));
        };

        img.src = svgUrl;
    });
}

// Gera estrutura hierárquica limpa em HTML compatível com Microsoft Word (.doc/.docx)
function buildWordDocumentHTML(title) {
    function renderTree(parentId, level) {
        const children = nodes.filter(n => n.parent === parentId);
        if (children.length === 0) return '';

        const tag = level === 0 ? 'ul' : 'ul';
        const items = children.map(child => {
            const cleanText = child.text.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>?/gm, '').trim();
            return `<li style="margin-bottom: 6pt; font-size: ${level === 0 ? '13pt' : '11pt'};">
                <strong>${cleanText}</strong>
                ${renderTree(child.id, level + 1)}
            </li>`;
        }).join('');

        return `<${tag} style="margin-top: 4pt; margin-bottom: 8pt;">${items}</${tag}>`;
    }

    const root = nodes.find(n => !n.parent);
    const rootTitle = root ? root.text.replace(/<[^>]*>?/gm, '').trim() : title;

    return `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head>
        <meta charset="utf-8">
        <title>${title}</title>
        <style>
            body { font-family: 'Calibri', 'Arial', sans-serif; color: #1E293B; line-height: 1.5; }
            h1 { color: #FF5E00; font-size: 20pt; border-bottom: 2px solid #FF5E00; padding-bottom: 6pt; }
            h2 { color: #0F172A; font-size: 15pt; margin-top: 14pt; }
        </style>
    </head>
    <body>
        <h1>${title}</h1>
        <h2>Tópico Central: ${rootTitle}</h2>
        ${root ? renderTree(root.id, 0) : ''}
    </body>
    </html>`;
}

function initDownloadMenu() {
    document.querySelectorAll('#downloadMenu button').forEach(btn => {
        btn.onclick = async () => {
            const format = btn.getAttribute('data-format');
            const rawTitle = mapTitleInput ? mapTitleInput.value.trim() : 'Mapa';
            const currentTitle = rawTitle.replace(/[^a-zA-Z0-9À-ÿ_-]/g, '_') || 'Mapa_Mental';
            
            try {
                if (format === 'svg') {
                    const { svgString } = buildMapSVGData();
                    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
                    downloadBlob(blob, `${currentTitle}.svg`);
                    showToast('Download SVG concluído!');

                } else if (format === 'png') {
                    showToast('A gerar imagem PNG...');
                    const { svgString, width, height } = buildMapSVGData();
                    const canvas = await renderSVGToCanvas(svgString, width, height);
                    
                    canvas.toBlob((blob) => {
                        if (!blob) {
                            showToast('Erro ao gerar o ficheiro PNG.');
                            return;
                        }
                        downloadBlob(blob, `${currentTitle}.png`);
                        showToast('Download PNG concluído!');
                    }, 'image/png');

                } else if (format === 'pdf') {
                    if (typeof window.jspdf === 'undefined') {
                        throw new Error('Biblioteca jsPDF não carregada.');
                    }
                    showToast('A gerar documento PDF...');
                    const { svgString, width, height } = buildMapSVGData();
                    const canvas = await renderSVGToCanvas(svgString, width, height);
                    const imgData = canvas.toDataURL('image/png');

                    const { jsPDF } = window.jspdf;
                    const orientation = width >= height ? 'landscape' : 'portrait';
                    const pdf = new jsPDF({
                        orientation: orientation,
                        unit: 'px',
                        format: [width, height]
                    });
                    pdf.addImage(imgData, 'PNG', 0, 0, width, height);
                    pdf.save(`${currentTitle}.pdf`);
                    showToast('Download PDF concluído!');

                } else if (format === 'docx') {
                    showToast('A gerar documento Word...');
                    const docHTML = buildWordDocumentHTML(rawTitle);
                    const blob = new Blob(['\ufeff', docHTML], {
                        type: 'application/msword;charset=utf-8'
                    });
                    downloadBlob(blob, `${currentTitle}.doc`);
                    showToast('Download Word concluído!');
                }
            } catch (err) {
                console.error(err);
                showToast('Erro ao exportar: ' + err.message);
            }
        };
    });
}

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }, 150);
}

function initAIAndFiles() {
    document.getElementById('btnGenerateAI').onclick = () => {
        const promptText = document.getElementById('aiPromptInput').value.trim();
        if (!promptText) return;
        
        nodes = [
            { id: 'node-root', text: promptText, x: 5000, y: 5000, parent: null, color: '#FF5E00', width: 180, height: 60, fontSize: 14 },
            { id: 'n-1', text: 'Conceito Inicial', x: 5300, y: 4900, parent: 'node-root', color: '#38BDF8', width: 180, height: 60, fontSize: 14 },
            { id: 'n-2', text: 'Aplicações Práticas', x: 5300, y: 5000, parent: 'node-root', color: '#4ADE80', width: 180, height: 60, fontSize: 14 },
            { id: 'n-3', text: 'Próximos Passos', x: 5300, y: 5100, parent: 'node-root', color: '#A855F7', width: 180, height: 60, fontSize: 14 }
        ];
        centerOnNode('node-root');
        render();
        showToast('Mapa gerado com sucesso!');
    };

    document.getElementById('fileUpload').onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                if (file.name.toLowerCase().endsWith('.json')) {
                    const data = JSON.parse(event.target.result);
                    nodes = data.nodes || data;
                    if (data.title) {
                        if (mapTitleInput) mapTitleInput.value = data.title;
                        if (mapTitleTopInput) mapTitleTopInput.value = data.title;
                    }
                } else if (file.type.startsWith('image/') || file.type.startsWith('video/') || file.type.startsWith('audio/') || file.type==='application/pdf') {
                    const dataUrl = event.target.result; nodes=[{id:'node-root',text:file.name,x:5000,y:5000,parent:null,color:'#FF5E00',width:260,height:90,fontSize:14,attachments:[{name:file.name,type:file.type,data:dataUrl}]}];
                } else if (file.name.toLowerCase().endsWith('.svg')) {
                    const parsed = new DOMParser().parseFromString(event.target.result,'image/svg+xml');
                    const labels = Array.from(parsed.querySelectorAll('text')).map(t=>t.textContent.trim()).filter(Boolean);
                    const title = parsed.querySelector('title')?.textContent || file.name; nodes=[{id:'node-root',text:title,x:5000,y:5000,parent:null,color:'#FF5E00',width:220,height:70,fontSize:14}]; labels.forEach((v,i)=>nodes.push({id:'import-'+i,text:v,x:5300,y:4900+i*100,parent:'node-root',color:'#38BDF8',width:200,height:60,fontSize:14}));
                } else {
                    const lines = event.target.result.split('\n').filter(l => l.trim() !== '');
                    nodes = [{ id: 'node-root', text: file.name, x: 5000, y: 5000, parent: null, color: '#FF5E00', width: 180, height: 60, fontSize: 14 }];
                    let lastId = 'node-root';
                    lines.forEach((line, idx) => {
                        const id = 'node-' + idx;
                        nodes.push({ id, text: line.trim(), x: 5300, y: 4900 + (idx * 90), parent: lastId, color: '#38BDF8', width: 180, height: 60, fontSize: 14 });
                        lastId = id;
                    });
                }
                centerOnNode('node-root');
                render();
                showToast('Ficheiro importado com sucesso!');
            } catch (err) {
                showToast('Erro ao ler o ficheiro.');
            }
        };
        if(file.type.startsWith('image/') || file.type.startsWith('video/') || file.type.startsWith('audio/') || file.type==='application/pdf') reader.readAsDataURL(file); else reader.readAsText(file);
    };
}

function initAuth() {
    const authModal = document.getElementById('authModal');
    const btnLoginModal = document.getElementById('btnLoginModal');
    const btnLogout = document.getElementById('btnLogout');
    const btnAuthSubmit = document.getElementById('btnAuthSubmit');
    const authEmail = document.getElementById('authEmail');
    const authPassword = document.getElementById('authPassword');
    const toggleAuthMode = document.getElementById('toggleAuthMode');
    const authTitle = document.getElementById('authTitle');
    let isRegistering = false;

    document.getElementById('btnLoginModal').onclick = () => authModal.classList.remove('hidden');
    document.getElementById('closeAuthModal').onclick = () => authModal.classList.add('hidden');

    toggleAuthMode.onclick = (e) => {
        e.preventDefault();
        isRegistering = !isRegistering;
        authTitle.textContent = isRegistering ? 'Criar Conta no Genius Mind' : 'Entrar no Genius Mind';
        btnAuthSubmit.textContent = isRegistering ? 'Registar' : 'Entrar';
        toggleAuthMode.textContent = isRegistering ? 'Entrar' : 'Registe-se';
    };

    btnAuthSubmit.onclick = async () => {
        const email = authEmail.value;
        const pass = authPassword.value;
        try {
            if (isRegistering) {
                await auth.createUserWithEmailAndPassword(email, pass);
                showToast('Conta criada com sucesso!');
            } else {
                await auth.signInWithEmailAndPassword(email, pass);
                showToast('Sessão iniciada com sucesso!');
            }
            authModal.classList.add('hidden');
        } catch (err) {
            showToast('Erro: ' + err.message);
        }
    };

    btnLogout.onclick = async () => {
        await auth.signOut();
        showToast('Sessão terminada.');
    };

    document.getElementById('btnForgotPass').onclick = async () => {
        const email = authEmail.value;
        if (!email) {
            showToast('Insira o seu e-mail primeiro.');
            return;
        }
        try {
            await auth.sendPasswordResetEmail(email);
            showToast('E-mail de recuperação enviado!');
        } catch (e) {
            showToast('Erro: ' + e.message);
        }
    };

    auth.onAuthStateChanged(user => {
        if (user) {
            btnLoginModal.classList.add('hidden');
            btnLogout.classList.remove('hidden');
            btnLogout.textContent = `🚪 Sair (${user.email.split('@')[0]})`;
            const folderSelect = document.getElementById('saveFolderSelect');
            if (folderSelect && typeof db !== 'undefined') {
                db.collection('folders').where('owner', '==', user.uid).get().then(snapshot => {
                    const names = ['Geral', ...snapshot.docs.map(d => d.data().name).filter(Boolean)];
                    const unique = [...new Set(names)].sort((a,b) => a.localeCompare(b, 'pt-BR'));
                    folderSelect.innerHTML = '';
                    unique.forEach(name => { const option = document.createElement('option'); option.value = name; option.textContent = name; folderSelect.appendChild(option); });
                    folderSelect.value = unique.includes(currentFolder) ? currentFolder : 'Geral';
                }).catch(err => console.warn('Não foi possível carregar pastas:', err));
            }
        } else {
            btnLoginModal.classList.remove('hidden');
            btnLogout.classList.add('hidden');
        }
    });
}


function renderAttachmentPreview(){
 const box=document.getElementById('nodeAttachmentsPreview'); if(!box)return; box.innerHTML='';
 tempAttachments.forEach((a,i)=>{const chip=document.createElement('div');chip.className='attachment-chip';const label=document.createElement('span');label.textContent=(a.type||'').startsWith('image/')?'🖼️ ': '📎 ';label.textContent+=a.name||'Anexo';const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.title='Remover anexo';remove.onclick=()=>{tempAttachments.splice(i,1);renderAttachmentPreview();};chip.append(label,remove);box.appendChild(chip);});
}
function initTheme(){
 const key='geniusMindTheme'; const saved=localStorage.getItem(key)||'dark'; document.body.classList.toggle('light-theme',saved==='light');
 const btn=document.getElementById('btnTheme'); const update=()=>{const light=document.body.classList.contains('light-theme');btn.textContent=light?'🌙 Tema escuro':'☀️ Tema claro';}; update();
 btn.onclick=()=>{document.body.classList.toggle('light-theme');localStorage.setItem(key,document.body.classList.contains('light-theme')?'light':'dark');update();};
}


async function uploadNodeAttachments(uid, mapId){
 const result=[];
 for(const node of nodes){
  const copy={...node,attachments:[]};
  for(const att of (node.attachments||[])){
   if(att.data && att.data.startsWith('data:')){
    const safeName=(att.name||'anexo').replace(/[^a-zA-Z0-9._-]/g,'_');
    const ref=storage.ref().child(`users/${uid}/maps/${mapId}/${node.id}/${Date.now()}_${safeName}`);
    const uploaded=await ref.putString(att.data,'data_url',{contentType:att.type||'application/octet-stream'});
    copy.attachments.push({name:att.name,type:att.type,url:await uploaded.ref.getDownloadURL()});
   } else copy.attachments.push(att);
  }
  result.push(copy);
 }
 return result;
}
