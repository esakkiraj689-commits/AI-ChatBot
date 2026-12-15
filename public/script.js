(() => {
  'use strict';

  const STORAGE_KEYS = {
    CHATS: 'esakki_ai_chats_v1',
    ACTIVE_CHAT: 'esakki_ai_active_chat_v1',
    THEME: 'esakki_ai_theme_v1',
    LANGUAGE: 'esakki_ai_language_v1',
  };

  const MAX_MESSAGE_LENGTH = 4000;

  // DOM Elements
  const sidebar = document.getElementById('sidebar');
  const sidebarBackdrop = document.getElementById('sidebar-backdrop');
  const openSidebarBtn = document.getElementById('open-sidebar-btn');
  const closeSidebarBtn = document.getElementById('close-sidebar-btn');
  const newChatBtn = document.getElementById('new-chat-btn');
  const mobileNewChatBtn = document.getElementById('mobile-new-chat-btn');
  const chatHistoryList = document.getElementById('chat-history-list');
  const chatCountBadge = document.getElementById('chat-count-badge');
  const languageSelect = document.getElementById('language-select');
  const themeToggleBtn = document.getElementById('theme-toggle-btn');
  const themeToggleLabel = document.getElementById('theme-toggle-label');
  const themeIconSun = document.getElementById('theme-icon-sun');
  const themeIconMoon = document.getElementById('theme-icon-moon');

  const sidebarStatusDot = document.getElementById('sidebar-status-dot');
  const sidebarStatusText = document.getElementById('sidebar-status-text');
  const sidebarModelName = document.getElementById('sidebar-model-name');
  const recheckApiBtn = document.getElementById('recheck-api-btn');

  const headerStatusPill = document.getElementById('header-status-pill');
  const headerStatusDot = document.getElementById('header-status-dot');
  const headerStatusText = document.getElementById('header-status-text');
  const activeChatTitle = document.getElementById('active-chat-title');
  const modelBadge = document.getElementById('model-badge');

  const chatScrollContainer = document.getElementById('chat-scroll-container');
  const welcomeScreen = document.getElementById('welcome-screen');
  const messagesList = document.getElementById('messages-list');
  const scrollBottomBtn = document.getElementById('scroll-bottom-btn');

  const chatForm = document.getElementById('chat-form');
  const messageInput = document.getElementById('message-input');
  const sendBtn = document.getElementById('send-btn');
  const charCounter = document.getElementById('char-counter');
  const toastEl = document.getElementById('toast');

  // State
  let chats = [];
  let activeChatId = null;
  let isLoading = false;
  let toastTimer = null;

  // =========================================================================
  // Initialization
  // =========================================================================
  function init() {
    loadTheme();
    loadLanguage();
    loadChats();
    bindEvents();
    renderChatHistory();
    renderActiveChat();
    updateComposerState();
    checkApiStatus(true);
  }

  function bindEvents() {
    openSidebarBtn.addEventListener('click', openSidebar);
    closeSidebarBtn.addEventListener('click', closeSidebar);
    sidebarBackdrop.addEventListener('click', closeSidebar);

    newChatBtn.addEventListener('click', () => startNewChat(true));
    mobileNewChatBtn.addEventListener('click', () => startNewChat(true));

    themeToggleBtn.addEventListener('click', toggleTheme);
    languageSelect.addEventListener('change', handleLanguageChange);

    recheckApiBtn.addEventListener('click', () => checkApiStatus(true));
    headerStatusPill.addEventListener('click', () => checkApiStatus(true));

    // Starter prompt cards
    document.querySelectorAll('.starter-card').forEach((card) => {
      card.addEventListener('click', () => {
        const prompt = card.getAttribute('data-prompt');
        if (prompt && !isLoading) {
          sendMessage(prompt);
        }
      });
    });

    // Input & keyboard handling
    messageInput.addEventListener('input', () => {
      autoResizeTextarea();
      updateComposerState();
    });

    messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        submitCurrentInput();
      }
    });

    chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      submitCurrentInput();
    });

    // Scroll handling for floating "scroll to bottom" button
    chatScrollContainer.addEventListener('scroll', updateScrollButtonVisibility);
    scrollBottomBtn.addEventListener('click', () => scrollToBottom(true));

    // Close mobile sidebar on Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sidebar.classList.contains('open')) {
        closeSidebar();
      }
    });
  }

  // =========================================================================
  // Theme & Language Persistence
  // =========================================================================
  function loadTheme() {
    let theme = 'dark';
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.THEME);
      if (saved === 'light' || saved === 'dark') {
        theme = saved;
      }
    } catch (_) {
      // Ignore storage errors
    }
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'light') {
      themeToggleLabel.textContent = 'Dark Mode';
      themeIconSun.classList.add('hidden');
      themeIconMoon.classList.remove('hidden');
    } else {
      themeToggleLabel.textContent = 'Light Mode';
      themeIconSun.classList.remove('hidden');
      themeIconMoon.classList.add('hidden');
    }
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, theme);
    } catch (_) {
      // Ignore storage errors
    }
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  }

  function loadLanguage() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.LANGUAGE);
      if (saved && ['auto', 'english', 'tamil', 'tanglish'].includes(saved)) {
        languageSelect.value = saved;
      }
    } catch (_) {
      // Ignore storage errors
    }
  }

  function handleLanguageChange() {
    try {
      localStorage.setItem(STORAGE_KEYS.LANGUAGE, languageSelect.value);
    } catch (_) {
      // Ignore storage errors
    }
    const labels = {
      auto: 'Auto language mode (EN / தமிழ் / Tanglish)',
      english: 'Reply language set to English',
      tamil: 'Reply language set to தமிழ் (Tamil)',
      tanglish: 'Reply language set to Tanglish',
    };
    showToast(labels[languageSelect.value] || 'Language updated');
  }

  // =========================================================================
  // LocalStorage Chat History Management
  // =========================================================================
  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return `chat_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function loadChats() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CHATS);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        chats = parsed.filter(
          (c) => c && typeof c.id === 'string' && Array.isArray(c.messages)
        );
      }
      const savedActive = localStorage.getItem(STORAGE_KEYS.ACTIVE_CHAT);
      if (savedActive && chats.some((c) => c.id === savedActive)) {
        activeChatId = savedActive;
      } else if (chats.length > 0) {
        activeChatId = chats[0].id;
      } else {
        activeChatId = null;
      }
    } catch (_) {
      chats = [];
      activeChatId = null;
    }
  }

  function saveChats() {
    try {
      localStorage.setItem(STORAGE_KEYS.CHATS, JSON.stringify(chats));
      if (activeChatId) {
        localStorage.setItem(STORAGE_KEYS.ACTIVE_CHAT, activeChatId);
      } else {
        localStorage.removeItem(STORAGE_KEYS.ACTIVE_CHAT);
      }
    } catch (_) {
      showToast('Unable to save chat history to browser storage.');
    }
  }

  function getActiveChat() {
    return chats.find((c) => c.id === activeChatId) || null;
  }

  function createChatTitle(text) {
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (!cleaned) return 'New Chat';
    return cleaned.length > 42 ? `${cleaned.slice(0, 42)}...` : cleaned;
  }

  function startNewChat(focusInput = false) {
    if (isLoading) return;
    activeChatId = null;
    saveChats();
    renderChatHistory();
    renderActiveChat();
    closeSidebar();
    if (focusInput) {
      messageInput.focus();
    }
  }

  function selectChat(chatId) {
    if (isLoading) return;
    if (!chats.some((c) => c.id === chatId)) return;
    activeChatId = chatId;
    saveChats();
    renderChatHistory();
    renderActiveChat();
    closeSidebar();
  }

  function deleteChat(chatId) {
    if (isLoading) {
      showToast('Please wait for the current response to finish.');
      return;
    }
    const index = chats.findIndex((c) => c.id === chatId);
    if (index === -1) return;

    chats.splice(index, 1);

    if (activeChatId === chatId) {
      activeChatId = chats.length > 0 ? chats[0].id : null;
    }

    saveChats();
    renderChatHistory();
    renderActiveChat();
    showToast('Conversation deleted');
  }

  function formatRelativeTime(timestamp) {
    if (!timestamp) return '';
    const diffMs = Date.now() - Number(timestamp);
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Date(timestamp).toLocaleDateString();
  }

  function renderChatHistory() {
    chatCountBadge.textContent = String(chats.length);
    chatHistoryList.innerHTML = '';

    if (chats.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = 'No recent chats yet. Start a conversation to save it here automatically.';
      chatHistoryList.appendChild(empty);
      return;
    }

    const sortedChats = [...chats].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    for (const chat of sortedChats) {
      const item = document.createElement('div');
      item.className = `history-item${chat.id === activeChatId ? ' active' : ''}`;

      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'history-item-main';
      selectBtn.setAttribute('title', chat.title || 'New Chat');
      selectBtn.addEventListener('click', () => selectChat(chat.id));

      selectBtn.innerHTML = `
        <svg class="history-chat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        </svg>
        <div class="history-text-col">
          <span class="history-title"></span>
          <span class="history-meta"></span>
        </div>
      `;
      selectBtn.querySelector('.history-title').textContent = chat.title || 'New Chat';
      const msgCount = chat.messages.filter((m) => !m.isError).length;
      selectBtn.querySelector('.history-meta').textContent = `${msgCount} msg${msgCount === 1 ? '' : 's'} • ${formatRelativeTime(chat.updatedAt)}`;

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'history-delete-btn';
      deleteBtn.setAttribute('aria-label', `Delete conversation ${chat.title || 'New Chat'}`);
      deleteBtn.setAttribute('title', 'Delete chat');
      deleteBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="3 6 5 6 21 6"></polyline>
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
          <path d="M10 11v6M14 11v6"></path>
          <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
        </svg>
      `;
      deleteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteChat(chat.id);
      });

      item.appendChild(selectBtn);
      item.appendChild(deleteBtn);
      chatHistoryList.appendChild(item);
    }
  }

  // =========================================================================
  // Chat Rendering & Safe Markdown Formatting
  // =========================================================================
  function renderActiveChat() {
    const activeChat = getActiveChat();
    messagesList.innerHTML = '';

    if (!activeChat || activeChat.messages.length === 0) {
      activeChatTitle.textContent = 'New Chat';
      welcomeScreen.classList.remove('hidden');
      messagesList.classList.add('hidden');
      updateScrollButtonVisibility();
      return;
    }

    activeChatTitle.textContent = activeChat.title || 'Conversation';
    welcomeScreen.classList.add('hidden');
    messagesList.classList.remove('hidden');

    for (const msg of activeChat.messages) {
      appendMessageElement(msg);
    }

    scrollToBottom(false);
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatInlineMarkdown(escapedLine) {
    let formatted = escapedLine;

    // Inline code
    formatted = formatted.replace(/`([^`]+)`/g, '<code>$1</code>');

    // Bold (**text**)
    formatted = formatted.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    // Italic (*text*)
    formatted = formatted.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');

    // Safe https/http links
    formatted = formatted.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
    );

    return formatted;
  }

  function renderMarkdownToFragment(rawText) {
    const container = document.createElement('div');
    const codeBlocks = [];

    // Extract fenced code blocks first so inner markdown isn't altered
    const textWithPlaceholders = String(rawText || '').replace(
      /```([a-zA-Z0-9_+-]*)\r?\n([\s\S]*?)```/g,
      (_, lang, code) => {
        const index = codeBlocks.length;
        codeBlocks.push({
          lang: (lang || 'code').trim() || 'code',
          code: code.replace(/\n$/, ''),
        });
        return `\n@@CODE_BLOCK_${index}@@\n`;
      }
    );

    const lines = textWithPlaceholders.split(/\r?\n/);
    const htmlParts = [];
    let inUl = false;
    let inOl = false;

    const closeLists = () => {
      if (inUl) {
        htmlParts.push('</ul>');
        inUl = false;
      }
      if (inOl) {
        htmlParts.push('</ol>');
        inOl = false;
      }
    };

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();

      const codeMatch = trimmed.match(/^@@CODE_BLOCK_(\d+)@@$/);
      if (codeMatch) {
        closeLists();
        const blockIndex = Number(codeMatch[1]);
        const block = codeBlocks[blockIndex];
        htmlParts.push(
          `<div class="code-block-wrapper" data-code-index="${blockIndex}">` +
            `<div class="code-block-header">` +
              `<span>${escapeHtml(block.lang)}</span>` +
              `<button type="button" class="code-copy-btn">Copy code</button>` +
            `</div>` +
            `<pre><code>${escapeHtml(block.code)}</code></pre>` +
          `</div>`
        );
        continue;
      }

      if (!trimmed) {
        closeLists();
        continue;
      }

      // Headings
      const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        closeLists();
        const level = headingMatch[1].length;
        htmlParts.push(`<h${level}>${formatInlineMarkdown(escapeHtml(headingMatch[2]))}</h${level}>`);
        continue;
      }

      // Blockquote
      if (trimmed.startsWith('> ')) {
        closeLists();
        htmlParts.push(`<blockquote>${formatInlineMarkdown(escapeHtml(trimmed.slice(2)))}</blockquote>`);
        continue;
      }

      // Unordered list
      const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
      if (ulMatch) {
        if (inOl) {
          htmlParts.push('</ol>');
          inOl = false;
        }
        if (!inUl) {
          htmlParts.push('<ul>');
          inUl = true;
        }
        htmlParts.push(`<li>${formatInlineMarkdown(escapeHtml(ulMatch[1]))}</li>`);
        continue;
      }

      // Ordered list
      const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (inUl) {
          htmlParts.push('</ul>');
          inUl = false;
        }
        if (!inOl) {
          htmlParts.push('<ol>');
          inOl = true;
        }
        htmlParts.push(`<li>${formatInlineMarkdown(escapeHtml(olMatch[1]))}</li>`);
        continue;
      }

      closeLists();
      htmlParts.push(`<p>${formatInlineMarkdown(escapeHtml(rawLine))}</p>`);
    }

    closeLists();
    container.innerHTML = htmlParts.join('');

    // Wire up per-code-block copy buttons safely
    container.querySelectorAll('.code-block-wrapper').forEach((wrapper) => {
      const idx = Number(wrapper.getAttribute('data-code-index'));
      const btn = wrapper.querySelector('.code-copy-btn');
      if (btn && codeBlocks[idx]) {
        btn.addEventListener('click', async () => {
          const copied = await copyToClipboard(codeBlocks[idx].code);
          if (copied) {
            btn.textContent = 'Copied!';
            setTimeout(() => {
              btn.textContent = 'Copy code';
            }, 1600);
          }
        });
      }
    });

    return container;
  }

  function formatTime(timestamp) {
    if (!timestamp) return '';
    return new Date(timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function appendMessageElement(msg) {
    const roleClass = msg.isError ? 'error' : msg.role;
    const row = document.createElement('div');
    row.className = `message-row ${roleClass}`;

    const avatar = document.createElement('div');
    avatar.className = `message-avatar ${roleClass}`;
    if (msg.role === 'user') {
      avatar.textContent = 'You';
    } else if (msg.isError) {
      avatar.textContent = '!';
    } else {
      avatar.textContent = 'AI';
    }

    const body = document.createElement('div');
    body.className = 'message-body';

    const bubble = document.createElement('div');
    bubble.className = 'message-bubble';

    if (msg.role === 'user') {
      bubble.textContent = msg.content;
    } else if (msg.isError) {
      bubble.textContent = msg.content;
    } else {
      const rendered = renderMarkdownToFragment(msg.content);
      while (rendered.firstChild) {
        bubble.appendChild(rendered.firstChild);
      }
    }

    body.appendChild(bubble);

    const actions = document.createElement('div');
    actions.className = 'message-actions';

    if (msg.role === 'assistant' && !msg.isError) {
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'msg-action-btn';
      copyBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
        </svg>
        <span>Copy</span>
      `;
      copyBtn.addEventListener('click', async () => {
        const ok = await copyToClipboard(msg.content);
        if (ok) {
          copyBtn.classList.add('copied');
          copyBtn.querySelector('span').textContent = 'Copied!';
          showToast('Response copied to clipboard');
          setTimeout(() => {
            copyBtn.classList.remove('copied');
            copyBtn.querySelector('span').textContent = 'Copy';
          }, 1800);
        }
      });
      actions.appendChild(copyBtn);
    }

    if (msg.isError && msg.retryPrompt) {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'msg-action-btn';
      retryBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="23 4 23 10 17 10"></polyline>
          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
        </svg>
        <span>Retry</span>
      `;
      retryBtn.addEventListener('click', () => {
        if (!isLoading) {
          retryLastError(msg.retryPrompt);
        }
      });
      actions.appendChild(retryBtn);
    }

    if (msg.timestamp) {
      const timeEl = document.createElement('span');
      timeEl.className = 'msg-timestamp';
      timeEl.textContent = formatTime(msg.timestamp);
      actions.appendChild(timeEl);
    }

    if (actions.children.length > 0) {
      body.appendChild(actions);
    }

    row.appendChild(avatar);
    row.appendChild(body);
    messagesList.appendChild(row);
  }

  function createTypingIndicator() {
    const row = document.createElement('div');
    row.id = 'typing-indicator-row';
    row.className = 'message-row assistant';
    row.innerHTML = `
      <div class="message-avatar assistant">AI</div>
      <div class="message-body">
        <div class="message-bubble">
          <div class="typing-indicator">
            <div class="typing-dots" aria-hidden="true">
              <span></span><span></span><span></span>
            </div>
            <span>ESAKKI AI is thinking...</span>
          </div>
        </div>
      </div>
    `;
    return row;
  }

  // =========================================================================
  // Sending Messages & OpenAI Backend Integration
  // =========================================================================
  function submitCurrentInput() {
    const text = messageInput.value.trim();
    if (!text || isLoading) return;
    if (text.length > MAX_MESSAGE_LENGTH) {
      showToast(`Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`);
      return;
    }
    sendMessage(text);
  }

  async function sendMessage(text, isRetry = false) {
    const cleaned = text.trim();
    if (!cleaned || isLoading) return;

    let activeChat = getActiveChat();
    if (!activeChat) {
      activeChat = {
        id: generateId(),
        title: createChatTitle(cleaned),
        updatedAt: Date.now(),
        messages: [],
      };
      chats.unshift(activeChat);
      activeChatId = activeChat.id;
    }

    if (!isRetry) {
      const userMsg = {
        role: 'user',
        content: cleaned,
        timestamp: Date.now(),
      };
      activeChat.messages.push(userMsg);
      if (activeChat.messages.filter((m) => m.role === 'user').length === 1) {
        activeChat.title = createChatTitle(cleaned);
      }
    }

    activeChat.updatedAt = Date.now();
    saveChats();
    renderChatHistory();
    renderActiveChat();

    // Clear input after sending
    if (!isRetry) {
      messageInput.value = '';
      autoResizeTextarea();
    }

    setLoadingState(true);
    const typingRow = createTypingIndicator();
    messagesList.appendChild(typingRow);
    scrollToBottom(true);

    // Prepare valid conversation messages for OpenAI Responses API
    const payloadMessages = activeChat.messages
      .filter((m) => !m.isError && (m.role === 'user' || m.role === 'assistant'))
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: payloadMessages,
          languageMode: languageSelect.value,
        }),
      });

      const data = await response.json().catch(() => ({}));
      typingRow.remove();

      if (!response.ok) {
        const errorMsg = data.error || `Server error (${response.status}). Please try again.`;
        if (data.code === 'API_KEY_MISSING') {
          updateStatusUI('warning', 'API Key Missing');
        } else if (data.code === 'INVALID_API_KEY') {
          updateStatusUI('error', 'Invalid API Key');
        } else if (data.code === 'RATE_LIMITED') {
          updateStatusUI('warning', 'Rate Limited');
        }

        const errorEntry = {
          role: 'assistant',
          content: errorMsg,
          timestamp: Date.now(),
          isError: true,
          retryPrompt: cleaned,
        };
        activeChat.messages.push(errorEntry);
        activeChat.updatedAt = Date.now();
        saveChats();
        appendMessageElement(errorEntry);
        scrollToBottom(true);
        return;
      }

      const aiEntry = {
        role: 'assistant',
        content: data.reply,
        timestamp: Date.now(),
      };
      activeChat.messages.push(aiEntry);
      activeChat.updatedAt = Date.now();
      saveChats();

      if (data.model) {
        modelBadge.textContent = data.model;
        sidebarModelName.textContent = `Model: ${data.model}`;
      }
      updateStatusUI('connected', 'Connected');

      renderChatHistory();
      appendMessageElement(aiEntry);
      scrollToBottom(true);
    } catch (_) {
      typingRow.remove();
      updateStatusUI('error', 'Offline');

      const networkErr = {
        role: 'assistant',
        content: 'Could not connect to the ESAKKI AI backend server. Make sure the Node.js server is running and try again.',
        timestamp: Date.now(),
        isError: true,
        retryPrompt: cleaned,
      };
      activeChat.messages.push(networkErr);
      activeChat.updatedAt = Date.now();
      saveChats();
      appendMessageElement(networkErr);
      scrollToBottom(true);
    } finally {
      setLoadingState(false);
    }
  }

  function retryLastError(promptText) {
    const activeChat = getActiveChat();
    if (!activeChat) return;

    // Remove trailing error bubble before retrying
    const last = activeChat.messages[activeChat.messages.length - 1];
    if (last && last.isError) {
      activeChat.messages.pop();
      saveChats();
      renderActiveChat();
    }
    sendMessage(promptText, true);
  }

  function setLoadingState(loading) {
    isLoading = loading;
    updateComposerState();
  }

  // =========================================================================
  // API Connection Status Check
  // =========================================================================
  async function checkApiStatus(verifyLive = false) {
    updateStatusUI('checking', 'Checking...');
    try {
      const url = verifyLive ? '/api/health?verify=true' : '/api/health';
      const res = await fetch(url);
      if (!res.ok) {
        updateStatusUI('error', 'Server Error');
        return;
      }
      const data = await res.json();
      if (data.model) {
        modelBadge.textContent = data.model;
        sidebarModelName.textContent = `Model: ${data.model}`;
      }

      if (data.status === 'connected' || data.status === 'ready') {
        updateStatusUI('connected', 'API Connected');
      } else if (data.status === 'needs_key') {
        updateStatusUI('warning', 'API Key Missing');
      } else if (data.status === 'invalid_key') {
        updateStatusUI('error', 'Invalid API Key');
      } else if (data.status === 'rate_limited') {
        updateStatusUI('warning', 'Rate Limited');
      } else {
        updateStatusUI('error', 'API Unavailable');
      }
    } catch (_) {
      updateStatusUI('error', 'Server Offline');
    }
  }

  function updateStatusUI(level, label) {
    const dotClass = `status-dot ${level}`;
    sidebarStatusDot.className = dotClass;
    headerStatusDot.className = dotClass;
    sidebarStatusText.textContent = label;
    headerStatusText.textContent = label;
  }

  // =========================================================================
  // UI Utilities (Composer, Scroll, Sidebar Drawer, Clipboard, Toast)
  // =========================================================================
  function autoResizeTextarea() {
    messageInput.style.height = 'auto';
    messageInput.style.height = `${Math.min(messageInput.scrollHeight, 180)}px`;
  }

  function updateComposerState() {
    const length = messageInput.value.length;
    const hasText = messageInput.value.trim().length > 0;
    sendBtn.disabled = isLoading || !hasText || length > MAX_MESSAGE_LENGTH;

    if (length > 0) {
      charCounter.classList.remove('hidden');
      charCounter.textContent = `${length} / ${MAX_MESSAGE_LENGTH}`;
      charCounter.classList.toggle('limit-near', length > MAX_MESSAGE_LENGTH * 0.85);
    } else {
      charCounter.classList.add('hidden');
    }
  }

  function scrollToBottom(smooth = true) {
    requestAnimationFrame(() => {
      chatScrollContainer.scrollTo({
        top: chatScrollContainer.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto',
      });
      updateScrollButtonVisibility();
    });
  }

  function updateScrollButtonVisibility() {
    const distanceFromBottom =
      chatScrollContainer.scrollHeight -
      chatScrollContainer.scrollTop -
      chatScrollContainer.clientHeight;
    const hasMessages = !messagesList.classList.contains('hidden');
    scrollBottomBtn.classList.toggle('hidden', !hasMessages || distanceFromBottom < 120);
  }

  function openSidebar() {
    sidebar.classList.add('open');
    sidebarBackdrop.classList.add('visible');
  }

  function closeSidebar() {
    sidebar.classList.remove('open');
    sidebarBackdrop.classList.remove('visible');
  }

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {
      // Fallback below
    }

    try {
      const temp = document.createElement('textarea');
      temp.value = text;
      temp.setAttribute('readonly', '');
      temp.style.position = 'fixed';
      temp.style.left = '-9999px';
      document.body.appendChild(temp);
      temp.select();
      const success = document.execCommand('copy');
      document.body.removeChild(temp);
      return success;
    } catch (_) {
      return false;
    }
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 2400);
  }

  init();
})();
