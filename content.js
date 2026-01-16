// 微信公众号模板提取器 - Content Script

(function () {
    'use strict';

    // 状态管理
    const state = {
        isActive: false,
        currentMode: 'head', // 'head' 或 'tail'
        headElements: [],    // 存储开头区选中元素的信息
        tailElements: [],    // 存储结尾区选中元素的信息
        checkboxes: new Map(), // 存储复选框与元素的映射
        originalPadding: null  // 保存原始padding
    };

    // 初始化
    function init() {
        console.log('[模板提取器] Content script 已加载');

        // 监听来自popup的消息
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            console.log('[模板提取器] 收到消息:', message.action);

            try {
                switch (message.action) {
                    case 'startExtraction':
                        startExtraction(message.mode);
                        sendResponse({ success: true });
                        break;
                    case 'stopExtraction':
                        stopExtraction();
                        sendResponse({ success: true });
                        break;
                    case 'switchMode':
                        switchMode(message.mode);
                        sendResponse({ success: true });
                        break;
                    case 'generateTemplate':
                        const template = generateTemplate();
                        sendResponse({ template });
                        break;
                    case 'clearSelection':
                        clearSelection();
                        sendResponse({ success: true });
                        break;
                    case 'getState':
                        sendResponse({
                            isActive: state.isActive,
                            currentMode: state.currentMode,
                            headElements: state.headElements.map(e => ({ index: e.index, order: e.order })),
                            tailElements: state.tailElements.map(e => ({ index: e.index, order: e.order }))
                        });
                        break;
                    default:
                        sendResponse({ error: 'Unknown action' });
                }
            } catch (error) {
                console.error('[模板提取器] 处理消息错误:', error);
                sendResponse({ error: error.message });
            }

            return true; // 保持消息通道开放
        });
    }

    // 查找文章内容区域
    function findContentArea() {
        // 微信公众号文章的内容区域
        const selectors = [
            '#js_content',
            '.rich_media_content'
        ];

        for (const selector of selectors) {
            const element = document.querySelector(selector);
            if (element) {
                console.log('[模板提取器] 找到内容区域:', selector);
                return element;
            }
        }

        console.error('[模板提取器] 未找到内容区域');
        return null;
    }

    // 启动提取模式
    function startExtraction(mode = 'head') {
        console.log('[模板提取器] 启动提取模式');

        if (state.isActive) {
            console.log('[模板提取器] 已经在提取模式中');
            return;
        }

        const contentArea = findContentArea();
        if (!contentArea) {
            console.error('[模板提取器] 未找到文章内容区域');
            return;
        }

        state.isActive = true;
        state.currentMode = mode;

        // 保存原始padding并添加左侧空间
        state.originalPadding = contentArea.style.paddingLeft;
        contentArea.style.paddingLeft = '60px';
        contentArea.style.position = 'relative';

        // 为内容区添加标识类
        contentArea.classList.add('wte-extraction-active');

        // 添加复选框到内容元素
        addCheckboxesToContent(contentArea);

        console.log('[模板提取器] 提取模式已启动，共添加', state.checkboxes.size, '个复选框');
    }

    // 停止提取模式
    function stopExtraction() {
        console.log('[模板提取器] 停止提取模式');

        if (!state.isActive) return;

        state.isActive = false;

        // 移除所有复选框
        removeAllCheckboxes();

        // 恢复内容区样式
        const contentArea = findContentArea();
        if (contentArea) {
            contentArea.classList.remove('wte-extraction-active');
            contentArea.style.paddingLeft = state.originalPadding || '';
            if (!state.originalPadding) {
                contentArea.style.removeProperty('padding-left');
            }
        }

        console.log('[模板提取器] 提取模式已停止');
    }

    // 切换模式
    function switchMode(mode) {
        state.currentMode = mode;
        updateAllCheckboxStyles();
        console.log('[模板提取器] 切换到模式:', mode);
    }

    // 为内容元素添加复选框
    function addCheckboxesToContent(contentArea) {
        // 获取所有直接子元素
        const children = Array.from(contentArea.children);

        console.log('[模板提取器] 找到', children.length, '个子元素');

        let validIndex = 0;
        children.forEach((child, originalIndex) => {
            // 跳过不需要处理的元素
            if (shouldSkipElement(child)) {
                return;
            }

            createCheckbox(child, validIndex);
            validIndex++;
        });
    }

    // 是否应该跳过元素
    function shouldSkipElement(element) {
        // 跳过script和style标签
        if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'BR', 'HR'].includes(element.tagName)) {
            return true;
        }

        // 跳过空元素（没有文本且没有图片）
        const hasText = element.textContent.trim().length > 0;
        const hasImages = element.querySelectorAll('img').length > 0;
        if (!hasText && !hasImages) {
            return true;
        }

        // 跳过隐藏元素
        const style = window.getComputedStyle(element);
        if (style.display === 'none' || style.visibility === 'hidden') {
            return true;
        }

        // 跳过已经添加过复选框的元素
        if (element.querySelector('.wte-checkbox-wrapper')) {
            return true;
        }

        // 跳过我们自己添加的元素
        if (element.classList.contains('wte-checkbox-wrapper')) {
            return true;
        }

        return false;
    }

    // 创建复选框
    function createCheckbox(element, index) {
        // 确保元素有相对定位
        const originalPosition = window.getComputedStyle(element).position;
        if (originalPosition === 'static') {
            element.dataset.wteOriginalPosition = 'static';
            element.style.position = 'relative';
        }

        // 创建复选框容器
        const wrapper = document.createElement('div');
        wrapper.className = 'wte-checkbox-wrapper';
        wrapper.dataset.index = index;
        wrapper.dataset.tooltip = `第 ${index + 1} 个元素`;

        // 创建复选框
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'wte-checkbox';
        checkbox.dataset.index = index;

        // 创建标签
        const label = document.createElement('span');
        label.className = 'wte-checkbox-label';
        label.textContent = state.currentMode === 'head' ? '头' : '尾';

        // 创建序号
        const number = document.createElement('span');
        number.className = 'wte-checkbox-number';
        number.textContent = index + 1;

        wrapper.appendChild(checkbox);
        wrapper.appendChild(label);
        wrapper.appendChild(number);

        // 添加到元素
        element.insertBefore(wrapper, element.firstChild);

        // 保存映射关系
        state.checkboxes.set(index, {
            checkbox,
            wrapper,
            element,
            headSelected: false,
            tailSelected: false
        });

        // 绑定事件
        checkbox.addEventListener('change', (e) => {
            e.stopPropagation();
            handleCheckboxChange(e, index, element);
        });

        // 点击wrapper也触发checkbox
        wrapper.addEventListener('click', (e) => {
            if (e.target !== checkbox) {
                e.stopPropagation();
                checkbox.checked = !checkbox.checked;
                checkbox.dispatchEvent(new Event('change'));
            }
        });

        // 添加鼠标悬停效果
        element.addEventListener('mouseenter', () => highlightElement(element, true));
        element.addEventListener('mouseleave', () => highlightElement(element, false));
    }

    // 处理复选框变化
    function handleCheckboxChange(e, index, element) {
        const isChecked = e.target.checked;
        const checkboxData = state.checkboxes.get(index);

        if (!checkboxData) return;

        console.log('[模板提取器] 复选框变化:', index, isChecked, state.currentMode);

        // 获取元素的HTML（处理图片懒加载）
        const html = getCleanHTML(element);

        if (state.currentMode === 'head') {
            checkboxData.headSelected = isChecked;

            if (isChecked) {
                // 添加到开头区
                if (!state.headElements.find(e => e.index === index)) {
                    state.headElements.push({
                        index,
                        html,
                        order: state.headElements.length
                    });
                }
            } else {
                // 从开头区移除
                state.headElements = state.headElements.filter(e => e.index !== index);
                // 重新排序
                state.headElements.forEach((e, i) => e.order = i);
            }
        } else {
            checkboxData.tailSelected = isChecked;

            if (isChecked) {
                // 添加到结尾区
                if (!state.tailElements.find(e => e.index === index)) {
                    state.tailElements.push({
                        index,
                        html,
                        order: state.tailElements.length
                    });
                }
            } else {
                // 从结尾区移除
                state.tailElements = state.tailElements.filter(e => e.index !== index);
                // 重新排序
                state.tailElements.forEach((e, i) => e.order = i);
            }
        }

        updateCheckboxState(index);
        notifyPopup();
    }

    // 获取清理后的HTML
    function getCleanHTML(element) {
        // 克隆元素
        const clone = element.cloneNode(true);

        // 移除我们添加的复选框
        const checkboxWrapper = clone.querySelector('.wte-checkbox-wrapper');
        if (checkboxWrapper) {
            checkboxWrapper.remove();
        }

        // 移除我们添加的样式
        if (clone.dataset.wteOriginalPosition === 'static') {
            clone.style.removeProperty('position');
        }
        delete clone.dataset.wteOriginalPosition;
        clone.classList.remove('wte-element-highlight');

        // 处理图片懒加载：将data-src复制到src
        const images = clone.querySelectorAll('img[data-src]');
        images.forEach(img => {
            const dataSrc = img.getAttribute('data-src');
            if (dataSrc) {
                img.setAttribute('src', dataSrc);
            }
        });

        return clone.outerHTML;
    }

    // 更新复选框状态
    function updateCheckboxState(index) {
        const data = state.checkboxes.get(index);
        if (!data) return;

        const { checkbox, wrapper } = data;

        // 移除所有状态类
        wrapper.classList.remove('wte-selected-head', 'wte-selected-tail', 'wte-selected-both', 'wte-mode-head', 'wte-mode-tail');

        // 添加当前模式类
        wrapper.classList.add(state.currentMode === 'head' ? 'wte-mode-head' : 'wte-mode-tail');

        // 根据当前模式显示选中状态
        if (state.currentMode === 'head') {
            checkbox.checked = data.headSelected;
            wrapper.querySelector('.wte-checkbox-label').textContent = '头';
            if (data.headSelected) {
                wrapper.classList.add('wte-selected-head');
            }
        } else {
            checkbox.checked = data.tailSelected;
            wrapper.querySelector('.wte-checkbox-label').textContent = '尾';
            if (data.tailSelected) {
                wrapper.classList.add('wte-selected-tail');
            }
        }

        // 添加双选标记
        if (data.headSelected && data.tailSelected) {
            wrapper.classList.add('wte-selected-both');
        }
    }

    // 更新所有复选框样式
    function updateAllCheckboxStyles() {
        state.checkboxes.forEach((data, index) => {
            updateCheckboxState(index);
        });
    }

    // 高亮元素
    function highlightElement(element, isHighlighted) {
        if (isHighlighted) {
            element.classList.add('wte-element-highlight');
        } else {
            element.classList.remove('wte-element-highlight');
        }
    }

    // 生成模板
    function generateTemplate() {
        console.log('[模板提取器] 生成模板，开头:', state.headElements.length, '结尾:', state.tailElements.length);

        if (state.headElements.length === 0 && state.tailElements.length === 0) {
            return null;
        }

        // 按原始顺序（index）排列开头元素
        const sortedHead = [...state.headElements].sort((a, b) => a.index - b.index);

        // 按原始顺序（index）排列结尾元素
        const sortedTail = [...state.tailElements].sort((a, b) => a.index - b.index);

        // 拼接模板
        let template = '';

        // 添加模板头部注释
        template += '<!-- 微信公众号文章模板 - 由模板提取器生成 -->\n';
        template += '<!-- 生成时间: ' + new Date().toLocaleString('zh-CN') + ' -->\n\n';

        // 添加开头区内容
        if (sortedHead.length > 0) {
            template += '<!-- ===== 开头区内容 (' + sortedHead.length + '个元素) ===== -->\n';
            sortedHead.forEach((item, idx) => {
                template += '<!-- 开头元素 #' + (idx + 1) + ' -->\n';
                template += item.html + '\n\n';
            });
        }

        // 添加内容区占位符
        template += '<!-- ===== 内容区 ===== -->\n';
        template += '<p>内容区</p>\n\n';

        // 添加结尾区内容
        if (sortedTail.length > 0) {
            template += '<!-- ===== 结尾区内容 (' + sortedTail.length + '个元素) ===== -->\n';
            sortedTail.forEach((item, idx) => {
                template += '<!-- 结尾元素 #' + (idx + 1) + ' -->\n';
                template += item.html + '\n\n';
            });
        }

        template += '<!-- 模板结束 -->';

        return template;
    }

    // 清空选择
    function clearSelection() {
        console.log('[模板提取器] 清空选择');

        state.headElements = [];
        state.tailElements = [];

        // 更新所有复选框状态
        state.checkboxes.forEach((data, index) => {
            data.headSelected = false;
            data.tailSelected = false;
            data.checkbox.checked = false;
            data.wrapper.classList.remove('wte-selected-head', 'wte-selected-tail', 'wte-selected-both');
        });

        notifyPopup();
    }

    // 移除所有复选框
    function removeAllCheckboxes() {
        state.checkboxes.forEach((data) => {
            if (data.wrapper && data.wrapper.parentNode) {
                data.wrapper.remove();
            }
            // 恢复元素的原始position
            if (data.element) {
                if (data.element.dataset.wteOriginalPosition === 'static') {
                    data.element.style.removeProperty('position');
                }
                delete data.element.dataset.wteOriginalPosition;
                data.element.classList.remove('wte-element-highlight');
            }
        });

        state.checkboxes.clear();
    }

    // 通知popup更新
    function notifyPopup() {
        chrome.runtime.sendMessage({
            action: 'updateSelection',
            headElements: state.headElements.map(e => ({ index: e.index, order: e.order })),
            tailElements: state.tailElements.map(e => ({ index: e.index, order: e.order }))
        }).catch(() => {
            // popup可能未打开，忽略错误
        });
    }

    // 启动初始化
    init();
})();
