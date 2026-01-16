// DOM 元素
const elements = {
    header: document.querySelector('.header'),
    statusMessage: document.getElementById('status-message'),
    notWechat: document.getElementById('not-wechat'),
    mainControls: document.getElementById('main-controls'),
    btnStart: document.getElementById('btn-start'),
    btnStop: document.getElementById('btn-stop'),
    selectionInfo: document.getElementById('selection-info'),
    selectedCount: document.getElementById('selected-count'),
    generateSection: document.getElementById('generate-section'),
    btnGenerate: document.getElementById('btn-generate'),
    btnClear: document.getElementById('btn-clear'),
    templatePreview: document.getElementById('template-preview'),
    templateCode: document.getElementById('template-code'),
    previewStats: document.getElementById('preview-stats'),
    btnCopy: document.getElementById('btn-copy')
};

// 当前状态
let currentState = {
    isActive: false,
    selectedCount: 0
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

        const response = await chrome.tabs.sendMessage(tab.id, { action: 'getState' });

        if (response) {
            currentState.isActive = response.isActive || false;
            currentState.selectedCount = response.selectedCount || 0;
            updateUI();
        }
    } catch (error) {
        console.log('加载状态失败，可能content script未加载:', error);
    }
}

// 设置事件监听器
function setupEventListeners() {
    elements.btnStart.addEventListener('click', startExtraction);
    elements.btnStop.addEventListener('click', stopExtraction);
    elements.btnGenerate.addEventListener('click', generateTemplate);
    elements.btnClear.addEventListener('click', clearSelection);
    elements.btnCopy.addEventListener('click', copyTemplate);

    // 关闭状态消息
    document.getElementById('status-close').addEventListener('click', () => {
        elements.statusMessage.classList.add('hidden');
    });

    // 监听来自content script的消息
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === 'updateSelection') {
            currentState.selectedCount = message.selectedCount || 0;
            updateSelectionInfo();
        }
    });
}

// 启动提取模式
async function startExtraction() {
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        try {
            await chrome.tabs.sendMessage(tab.id, { action: 'startExtraction' });
        } catch (e) {
            console.log('Content script 未注入，正在注入...');

            await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                files: ['content.js']
            });

            await chrome.scripting.insertCSS({
                target: { tabId: tab.id },
                files: ['content.css']
            });

            await new Promise(resolve => setTimeout(resolve, 100));

            await chrome.tabs.sendMessage(tab.id, { action: 'startExtraction' });
        }

        currentState.isActive = true;
        updateUI();
        showStatus('提取模式已启动，请在页面上勾选段落', 'success');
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

// 生成模板
async function generateTemplate() {
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        const response = await chrome.tabs.sendMessage(tab.id, { action: 'generateTemplate' });

        if (response.error) {
            showStatus(response.error, 'error');
            return;
        }

        if (response.template) {
            elements.templateCode.textContent = response.template;
            elements.templatePreview.classList.remove('hidden');

            // 显示统计信息
            let statsText = '';
            if (response.headCount > 0) {
                statsText += `开头: ${response.headCount}个段落`;
            }
            if (response.tailCount > 0) {
                if (statsText) statsText += ' | ';
                statsText += `结尾: ${response.tailCount}个段落`;
            }
            elements.previewStats.textContent = statsText;

            if (response.warning) {
                showStatus(response.warning, 'info');
            } else {
                showStatus('模板生成成功！', 'success');
            }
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

        currentState.selectedCount = 0;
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
        elements.header.classList.add('hidden');
        elements.btnStart.classList.add('hidden');
        elements.btnStop.classList.remove('hidden');
        elements.selectionInfo.classList.remove('hidden');
        elements.generateSection.classList.remove('hidden');
    } else {
        elements.header.classList.remove('hidden');
        elements.btnStart.classList.remove('hidden');
        elements.btnStop.classList.add('hidden');
        elements.selectionInfo.classList.add('hidden');
        elements.generateSection.classList.add('hidden');
    }

    updateSelectionInfo();
}

// 更新选择信息
function updateSelectionInfo() {
    elements.selectedCount.textContent = currentState.selectedCount;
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
