// DOM 元素
const elements = {
    statusMessage: document.getElementById('status-message'),
    notWechat: document.getElementById('not-wechat'),
    mainControls: document.getElementById('main-controls'),
    btnStart: document.getElementById('btn-start'),
    btnStop: document.getElementById('btn-stop'),
    selectionInfo: document.getElementById('selection-info'),
    headCount: document.getElementById('head-count'),
    tailCount: document.getElementById('tail-count'),
    modeSelector: document.getElementById('mode-selector'),
    modeHead: document.getElementById('mode-head'),
    modeTail: document.getElementById('mode-tail'),
    generateSection: document.getElementById('generate-section'),
    btnGenerate: document.getElementById('btn-generate'),
    btnClear: document.getElementById('btn-clear'),
    templatePreview: document.getElementById('template-preview'),
    templateCode: document.getElementById('template-code'),
    btnCopy: document.getElementById('btn-copy')
};

// 当前状态
let currentState = {
    isActive: false,
    currentMode: 'head',
    headElements: [],
    tailElements: []
};

// 初始化
document.addEventListener('DOMContentLoaded', async () => {
    await checkCurrentTab();
    await loadState();
    setupEventListeners();
});

// 监听标签页切换
chrome.tabs.onActivated.addListener(async (activeInfo) => {
    await checkCurrentTab();
    await loadState();
});

// 监听标签页更新
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete' && tab.active) {
        await checkCurrentTab();
        await loadState();
    }
});


// 检查当前标签页是否是微信公众号
async function checkCurrentTab() {
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        if (!tab.url || !tab.url.includes('mp.weixin.qq.com')) {
            showNotWechat();
            return false;
        }

        hideNotWechat();
        return true;
    } catch (error) {
        console.error('检查标签页失败:', error);
        showNotWechat();
        return false;
    }
}

// 加载保存的状态
async function loadState() {
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        // 从content script获取状态
        const response = await chrome.tabs.sendMessage(tab.id, { action: 'getState' });

        if (response) {
            currentState = { ...currentState, ...response };
            updateUI();
        }
    } catch (error) {
        console.log('加载状态失败，可能content script未加载:', error);
    }
}

// 设置事件监听器
function setupEventListeners() {
    // 启动提取
    elements.btnStart.addEventListener('click', startExtraction);

    // 停止提取
    elements.btnStop.addEventListener('click', stopExtraction);

    // 模式切换
    elements.modeHead.addEventListener('click', () => switchMode('head'));
    elements.modeTail.addEventListener('click', () => switchMode('tail'));

    // 生成模板
    elements.btnGenerate.addEventListener('click', generateTemplate);

    // 清空选择
    elements.btnClear.addEventListener('click', clearSelection);

    // 复制代码
    elements.btnCopy.addEventListener('click', copyTemplate);

    // 监听来自content script的消息
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === 'updateSelection') {
            currentState.headElements = message.headElements || [];
            currentState.tailElements = message.tailElements || [];
            updateSelectionInfo();
        }
    });
}

// 启动提取模式
async function startExtraction() {
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        // 先尝试发送消息
        try {
            await chrome.tabs.sendMessage(tab.id, {
                action: 'startExtraction',
                mode: currentState.currentMode
            });
        } catch (e) {
            // 如果发送失败，说明 content script 未注入，尝试手动注入
            console.log('Content script 未注入，正在注入...');

            await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                files: ['content.js']
            });

            await chrome.scripting.insertCSS({
                target: { tabId: tab.id },
                files: ['content.css']
            });

            // 等待一小段时间让脚本初始化
            await new Promise(resolve => setTimeout(resolve, 100));

            // 重新发送消息
            await chrome.tabs.sendMessage(tab.id, {
                action: 'startExtraction',
                mode: currentState.currentMode
            });
        }

        currentState.isActive = true;
        updateUI();
        showStatus('提取模式已启动，点击文章内容进行选择', 'success');
    } catch (error) {
        console.error('启动提取失败:', error);
        showStatus('启动失败，请刷新页面后重试', 'error');
    }
}

// 停止提取模式
async function stopExtraction() {
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        await chrome.tabs.sendMessage(tab.id, { action: 'stopExtraction' });

        currentState.isActive = false;
        updateUI();
        showStatus('提取模式已停止', 'info');
    } catch (error) {
        console.error('停止提取失败:', error);
    }
}

// 切换选择模式
async function switchMode(mode) {
    currentState.currentMode = mode;

    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        await chrome.tabs.sendMessage(tab.id, { action: 'switchMode', mode });
    } catch (error) {
        console.error('切换模式失败:', error);
    }

    updateModeButtons();
}

// 生成模板
async function generateTemplate() {
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        const response = await chrome.tabs.sendMessage(tab.id, { action: 'generateTemplate' });

        if (response && response.template) {
            elements.templateCode.textContent = response.template;
            elements.templatePreview.classList.remove('hidden');
            showStatus('模板生成成功！', 'success');
        } else {
            showStatus('请先选择开头和结尾元素', 'error');
        }
    } catch (error) {
        console.error('生成模板失败:', error);
        showStatus('生成模板失败，请重试', 'error');
    }
}

// 清空选择
async function clearSelection() {
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        await chrome.tabs.sendMessage(tab.id, { action: 'clearSelection' });

        currentState.headElements = [];
        currentState.tailElements = [];
        elements.templatePreview.classList.add('hidden');
        updateSelectionInfo();
        showStatus('已清空所有选择', 'info');
    } catch (error) {
        console.error('清空选择失败:', error);
    }
}

// 复制模板
async function copyTemplate() {
    const template = elements.templateCode.textContent;

    if (!template) {
        showStatus('没有可复制的模板', 'error');
        return;
    }

    try {
        await navigator.clipboard.writeText(template);
        showStatus('模板已复制到剪贴板！', 'success');

        // 临时改变按钮文字
        const originalText = elements.btnCopy.innerHTML;
        elements.btnCopy.innerHTML = '✓ 已复制';
        setTimeout(() => {
            elements.btnCopy.innerHTML = originalText;
        }, 2000);
    } catch (error) {
        console.error('复制失败:', error);
        showStatus('复制失败，请手动复制', 'error');
    }
}

// 更新UI状态
function updateUI() {
    if (currentState.isActive) {
        elements.btnStart.classList.add('hidden');
        elements.btnStop.classList.remove('hidden');
        elements.selectionInfo.classList.remove('hidden');
        elements.modeSelector.classList.remove('hidden');
        elements.generateSection.classList.remove('hidden');
    } else {
        elements.btnStart.classList.remove('hidden');
        elements.btnStop.classList.add('hidden');
        elements.selectionInfo.classList.add('hidden');
        elements.modeSelector.classList.add('hidden');
        elements.generateSection.classList.add('hidden');
    }

    updateModeButtons();
    updateSelectionInfo();
}

// 更新模式按钮状态
function updateModeButtons() {
    if (currentState.currentMode === 'head') {
        elements.modeHead.classList.add('active');
        elements.modeTail.classList.remove('active');
    } else {
        elements.modeHead.classList.remove('active');
        elements.modeTail.classList.add('active');
    }
}

// 更新选择信息
function updateSelectionInfo() {
    elements.headCount.textContent = currentState.headElements.length;
    elements.tailCount.textContent = currentState.tailElements.length;
}

// 显示状态消息
function showStatus(text, type = 'info') {
    const icons = {
        success: '✓',
        error: '✕',
        info: 'ℹ'
    };

    elements.statusMessage.className = `status-message ${type}`;
    elements.statusMessage.querySelector('.status-icon').textContent = icons[type] || icons.info;
    elements.statusMessage.querySelector('.status-text').textContent = text;
    elements.statusMessage.classList.remove('hidden');

    // 3秒后自动隐藏
    setTimeout(() => {
        elements.statusMessage.classList.add('hidden');
    }, 3000);
}

// 显示非微信页面提示
function showNotWechat() {
    elements.notWechat.classList.remove('hidden');
    elements.mainControls.classList.add('hidden');
}

// 隐藏非微信页面提示
function hideNotWechat() {
    elements.notWechat.classList.add('hidden');
    elements.mainControls.classList.remove('hidden');
}
