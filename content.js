// 微信公众号模板提取器 - Content Script

(function () {
    'use strict';

    // 状态管理
    const state = {
        isActive: false,
        selectedElements: [],  // 存储选中元素的信息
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
                        startExtraction();
                        sendResponse({ success: true });
                        break;
                    case 'stopExtraction':
                        stopExtraction();
                        sendResponse({ success: true });
                        break;
                    case 'generateTemplate':
                        const result = generateTemplate();
                        sendResponse(result);
                        break;
                    case 'clearSelection':
                        clearSelection();
                        sendResponse({ success: true });
                        break;
                    case 'getState':
                        sendResponse({
                            isActive: state.isActive,
                            selectedCount: state.selectedElements.length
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
    function startExtraction() {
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

    // 为内容元素添加复选框
    function addCheckboxesToContent(contentArea) {
        const children = Array.from(contentArea.children);

        console.log('[模板提取器] 找到', children.length, '个子元素');

        let validIndex = 0;
        children.forEach((child) => {
            if (shouldSkipElement(child)) {
                return;
            }

            createCheckbox(child, validIndex);
            validIndex++;
        });
    }

    // 是否应该跳过元素
    function shouldSkipElement(element) {
        if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'BR', 'HR'].includes(element.tagName)) {
            return true;
        }

        // 特殊处理：公众号名片卡片不应跳过
        if (element.classList.contains('mp_profile_iframe_wrp')) {
            return false;
        }

        const hasText = element.textContent.trim().length > 0;
        const hasImages = element.querySelectorAll('img').length > 0;
        const hasIframes = element.querySelectorAll('iframe').length > 0;
        if (!hasText && !hasImages && !hasIframes) {
            return true;
        }

        const style = window.getComputedStyle(element);
        if (style.display === 'none' || style.visibility === 'hidden') {
            return true;
        }

        if (element.querySelector('.wte-checkbox-wrapper')) {
            return true;
        }

        if (element.classList.contains('wte-checkbox-wrapper')) {
            return true;
        }

        return false;
    }

    // 创建复选框
    function createCheckbox(element, index) {
        const originalPosition = window.getComputedStyle(element).position;
        if (originalPosition === 'static') {
            element.dataset.wteOriginalPosition = 'static';
            element.style.position = 'relative';
        }

        // 创建复选框容器
        const wrapper = document.createElement('div');
        wrapper.className = 'wte-checkbox-wrapper';
        wrapper.dataset.index = index;

        // 创建复选框
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'wte-checkbox';
        checkbox.dataset.index = index;

        // 创建序号标签
        const number = document.createElement('span');
        number.className = 'wte-checkbox-number';
        number.textContent = index + 1;

        wrapper.appendChild(checkbox);
        wrapper.appendChild(number);

        element.insertBefore(wrapper, element.firstChild);

        // 保存映射关系
        state.checkboxes.set(index, {
            checkbox,
            wrapper,
            element,
            selected: false
        });

        // 绑定事件
        checkbox.addEventListener('change', (e) => {
            e.stopPropagation();
            handleCheckboxChange(e, index, element);
        });

        wrapper.addEventListener('click', (e) => {
            if (e.target !== checkbox) {
                e.stopPropagation();
                checkbox.checked = !checkbox.checked;
                checkbox.dispatchEvent(new Event('change'));
            }
        });

        element.addEventListener('mouseenter', () => highlightElement(element, true));
        element.addEventListener('mouseleave', () => highlightElement(element, false));
    }

    // 处理复选框变化
    function handleCheckboxChange(e, index, element) {
        const isChecked = e.target.checked;
        const checkboxData = state.checkboxes.get(index);

        if (!checkboxData) return;

        console.log('[模板提取器] 复选框变化:', index, isChecked);

        const html = getCleanHTML(element);

        if (isChecked) {
            checkboxData.selected = true;
            if (!state.selectedElements.find(e => e.index === index)) {
                state.selectedElements.push({ index, html });
            }
            checkboxData.wrapper.classList.add('wte-selected');
        } else {
            checkboxData.selected = false;
            state.selectedElements = state.selectedElements.filter(e => e.index !== index);
            checkboxData.wrapper.classList.remove('wte-selected');
        }

        notifyPopup();
    }

    // 获取清理后的HTML
    function getCleanHTML(element) {
        const clone = element.cloneNode(true);

        const checkboxWrapper = clone.querySelector('.wte-checkbox-wrapper');
        if (checkboxWrapper) {
            checkboxWrapper.remove();
        }

        if (clone.dataset.wteOriginalPosition === 'static') {
            clone.style.removeProperty('position');
        }
        delete clone.dataset.wteOriginalPosition;
        clone.classList.remove('wte-element-highlight');

        const images = clone.querySelectorAll('img[data-src]');
        images.forEach(img => {
            const dataSrc = img.getAttribute('data-src');
            if (dataSrc) {
                img.setAttribute('src', dataSrc);
            }
        });

        return clone.outerHTML;
    }

    // 分析选中的段落，判断开头和结尾
    function analyzeSelection() {
        if (state.selectedElements.length === 0) {
            return { error: '请先勾选段落' };
        }

        // 按index排序
        const sorted = [...state.selectedElements].sort((a, b) => a.index - b.index);

        // 找出连续的段落组
        const groups = [];
        let currentGroup = [sorted[0]];

        for (let i = 1; i < sorted.length; i++) {
            // 如果当前段落和前一个段落连续
            if (sorted[i].index === sorted[i - 1].index + 1) {
                currentGroup.push(sorted[i]);
            } else {
                // 不连续，开始新的一组
                groups.push(currentGroup);
                currentGroup = [sorted[i]];
            }
        }
        groups.push(currentGroup); // 别忘了最后一组

        console.log('[模板提取器] 分析结果: 共', groups.length, '个连续区间');

        // 获取总元素数量
        const totalElements = state.checkboxes.size;
        const firstSelectedIndex = sorted[0].index;
        const lastSelectedIndex = sorted[sorted.length - 1].index;

        if (groups.length === 1) {
            // 只有一个连续区间，需要判断是开头还是结尾
            const isAtStart = firstSelectedIndex === 0;
            const isAtEnd = lastSelectedIndex === totalElements - 1;

            if (isAtStart && isAtEnd) {
                // 从头选到尾，全选了
                return {
                    error: '您勾选了从开头到结尾的所有段落，请只勾选开头和结尾部分，中间的内容区不要勾选'
                };
            } else if (isAtStart) {
                // 从开头开始的连续区间 → 视为开头模板
                return {
                    head: groups[0],
                    tail: [],
                    warning: '未勾选结尾段落，已将勾选的段落作为开头模板'
                };
            } else if (isAtEnd) {
                // 到结尾结束的连续区间 → 视为结尾模板
                return {
                    head: [],
                    tail: groups[0],
                    warning: '未勾选开头段落，已将勾选的段落作为结尾模板'
                };
            } else {
                // 在中间的连续区间，不确定是开头还是结尾
                return {
                    error: '勾选的段落在文章中间，无法判断是开头还是结尾。\n\n请确保：\n• 开头段落从第1个元素开始连续勾选\n• 或结尾段落勾选到最后一个元素'
                };
            }
        } else if (groups.length === 2) {
            // 两个区间
            const firstGroupEnd = groups[0][groups[0].length - 1].index;
            const secondGroupStart = groups[1][0].index;
            const secondGroupEnd = groups[1][groups[1].length - 1].index;

            // 验证第一组是否从开头开始
            if (firstSelectedIndex !== 0) {
                return {
                    error: '开头段落应该从第1个元素开始勾选'
                };
            }

            // 验证第二组是否到结尾结束
            if (secondGroupEnd !== totalElements - 1) {
                return {
                    error: '结尾段落应该勾选到最后一个元素'
                };
            }

            return {
                head: groups[0],
                tail: groups[1],
                warning: null
            };
        } else {
            // 三个及以上区间，不符合规则
            return {
                error: '勾选的段落不符合规则：只能勾选连续的开头段落和连续的结尾段落。\n\n当前勾选了 ' + groups.length + ' 个不连续的区间，请确保：\n• 开头段落是连续勾选的（从第1个开始）\n• 结尾段落是连续勾选的（到最后1个结束）\n• 中间的内容区不要勾选'
            };
        }
    }

    // 生成模板
    function generateTemplate() {
        console.log('[模板提取器] 生成模板，已选:', state.selectedElements.length, '个段落');

        const analysis = analyzeSelection();

        if (analysis.error) {
            return { error: analysis.error };
        }

        const { head, tail, warning } = analysis;

        // 拼接模板
        let template = '';

        template += '<!-- 微信公众号文章模板 - 由模板提取器生成 -->\n';
        template += '<!-- 生成时间: ' + new Date().toLocaleString('zh-CN') + ' -->\n\n';

        // 添加开头区内容
        if (head.length > 0) {
            template += '<!-- ===== 开头区内容 (' + head.length + '个元素) ===== -->\n';
            head.forEach((item, idx) => {
                template += '<!-- 开头元素 #' + (idx + 1) + ' -->\n';
                template += item.html + '\n\n';
            });
        }

        // 添加内容区占位符
        template += '<!-- ===== 内容区 ===== -->\n';
        template += '<p>内容区</p>\n\n';

        // 添加结尾区内容
        if (tail.length > 0) {
            template += '<!-- ===== 结尾区内容 (' + tail.length + '个元素) ===== -->\n';
            tail.forEach((item, idx) => {
                template += '<!-- 结尾元素 #' + (idx + 1) + ' -->\n';
                template += item.html + '\n\n';
            });
        }

        template += '<!-- 模板结束 -->';

        return {
            template,
            warning,
            headCount: head.length,
            tailCount: tail.length
        };
    }

    // 清空选择
    function clearSelection() {
        console.log('[模板提取器] 清空选择');

        state.selectedElements = [];

        state.checkboxes.forEach((data) => {
            data.selected = false;
            data.checkbox.checked = false;
            data.wrapper.classList.remove('wte-selected');
        });

        notifyPopup();
    }

    // 高亮元素
    function highlightElement(element, isHighlighted) {
        if (isHighlighted) {
            element.classList.add('wte-element-highlight');
        } else {
            element.classList.remove('wte-element-highlight');
        }
    }

    // 移除所有复选框
    function removeAllCheckboxes() {
        state.checkboxes.forEach((data) => {
            if (data.wrapper && data.wrapper.parentNode) {
                data.wrapper.remove();
            }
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
            selectedCount: state.selectedElements.length
        }).catch(() => {
            // popup可能未打开，忽略错误
        });
    }

    // 启动初始化
    init();
})();
