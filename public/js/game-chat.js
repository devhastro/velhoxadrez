/**
 * Chat de sala minimizável — compartilhado entre Velha e Xadrez.
 */
(function (global) {
  const MAX_LOCAL = 100;

  let socket = null;
  let getRoomId = () => null;
  let getSenderName = () => "Jogador";
  let isChatEnabled = () => false;

  let minimized = true;
  let unread = 0;
  let currentRoom = null;
  let mySocketId = null;

  let root, bar, panel, messagesEl, inputEl, sendBtn, unreadEl, roomLabelEl;

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatTime(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  }

  function buildUi() {
    root = document.createElement("div");
    root.className = "game-chat-root is-minimized is-disabled";
    root.innerHTML =
      '<button type="button" class="game-chat-bar" id="gameChatBar" aria-expanded="false">' +
      '<span class="game-chat-bar-icon" aria-hidden="true">💬</span>' +
      "<span>Chat</span>" +
      '<span class="game-chat-unread" id="gameChatUnread"></span>' +
      "</button>" +
      '<div class="game-chat-panel" id="gameChatPanel">' +
      '<div class="game-chat-header">' +
      "<div><h4>Chat da sala</h4><div class=\"game-chat-room\" id=\"gameChatRoomLabel\">—</div></div>" +
      '<button type="button" class="game-chat-btn-icon" id="gameChatMinimize" title="Minimizar">−</button>' +
      "</div>" +
      '<div class="game-chat-messages" id="gameChatMessages" role="log" aria-live="polite"></div>' +
      '<form class="game-chat-form" id="gameChatForm">' +
      '<input type="text" id="gameChatInput" maxlength="500" placeholder="Mensagem..." autocomplete="off" disabled>' +
      '<button type="submit" id="gameChatSend" disabled>Enviar</button>' +
      "</form></div>";

    document.body.appendChild(root);

    bar = root.querySelector("#gameChatBar");
    panel = root.querySelector("#gameChatPanel");
    messagesEl = root.querySelector("#gameChatMessages");
    inputEl = root.querySelector("#gameChatInput");
    sendBtn = root.querySelector("#gameChatSend");
    unreadEl = root.querySelector("#gameChatUnread");
    roomLabelEl = root.querySelector("#gameChatRoomLabel");

    bar.addEventListener("click", () => setMinimized(false));
    root.querySelector("#gameChatMinimize").addEventListener("click", () => setMinimized(true));

    root.querySelector("#gameChatForm").addEventListener("submit", (e) => {
      e.preventDefault();
      sendMessage();
    });

    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });
  }

  function setMinimized(value) {
    minimized = value;
    root.classList.toggle("is-minimized", minimized);
    bar.setAttribute("aria-expanded", minimized ? "false" : "true");
    if (!minimized) {
      unread = 0;
      updateUnread();
      scrollToBottom();
      inputEl.focus();
    }
  }

  function updateUnread() {
    unreadEl.textContent = unread > 99 ? "99+" : String(unread);
    unreadEl.classList.toggle("visible", unread > 0);
  }

  function setEnabled(enabled) {
    root.classList.toggle("is-disabled", !enabled);
    inputEl.disabled = !enabled;
    sendBtn.disabled = !enabled;
    if (!enabled) {
      inputEl.placeholder = "Entre em uma sala para conversar";
    } else {
      inputEl.placeholder = "Mensagem...";
    }
  }

  function scrollToBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function isMine(msg) {
    return msg.socketId && mySocketId && msg.socketId === mySocketId;
  }

  function appendMessage(msg, skipUnread) {
    const emptyHint = messagesEl.querySelector("[data-empty]");
    if (emptyHint) emptyHint.remove();

    const el = document.createElement("div");
    if (msg.system) {
      el.className = "game-chat-msg system";
      el.textContent = msg.text;
    } else {
      const mine = isMine(msg);
      el.className = "game-chat-msg " + (mine ? "mine" : "theirs");
      const name = document.createElement("span");
      name.className = "game-chat-msg-name";
      const roleTag = msg.role ? " (" + msg.role + ")" : msg.spectator ? " (assist.)" : "";
      name.textContent = msg.name + roleTag + " · " + formatTime(msg.at);
      const body = document.createElement("span");
      body.textContent = msg.text;
      el.appendChild(name);
      el.appendChild(body);
    }
    messagesEl.appendChild(el);

    while (messagesEl.children.length > MAX_LOCAL) {
      messagesEl.removeChild(messagesEl.firstChild);
    }

    if (!skipUnread && minimized && !isMine(msg) && !msg.system) {
      unread++;
      updateUnread();
    }
    scrollToBottom();
  }

  function clearMessages() {
    messagesEl.innerHTML = "";
  }

  function sendMessage() {
    if (!isChatEnabled() || !socket || !socket.connected) return;
    const text = inputEl.value.trim();
    if (!text) return;
    const name = getSenderName();
    if (!name) {
      inputEl.placeholder = "Defina seu nome antes";
      return;
    }
    socket.emit("chatMessage", { text });
    inputEl.value = "";
  }

  function onRoomJoined(roomId) {
    currentRoom = roomId;
    roomLabelEl.textContent = roomId;
    clearMessages();
    setEnabled(true);
    setMinimized(false);
    appendMessage(
      {
        system: true,
        text: "Você entrou na sala. Converse com jogadores e espectadores.",
      },
      true
    );
  }

  function onRoomLeft() {
    currentRoom = null;
    roomLabelEl.textContent = "—";
    clearMessages();
    setEnabled(false);
    setMinimized(true);
    unread = 0;
    updateUnread();
  }

  function init(options) {
    if (!options || !options.socket) return;
    socket = options.socket;
    getRoomId = options.getRoomId || getRoomId;
    getSenderName = options.getSenderName || getSenderName;
    isChatEnabled = options.isChatEnabled || isChatEnabled;

    if (!root) buildUi();

    socket.on("connect", () => {
      mySocketId = socket.id;
    });
    if (socket.connected) mySocketId = socket.id;

    socket.on("chatMessage", (msg) => {
      if (!currentRoom || getRoomId() !== currentRoom) return;
      appendMessage(msg);
    });

    socket.on("chatHistory", (list) => {
      if (!currentRoom) return;
      clearMessages();
      const items = Array.isArray(list) ? list : [];
      if (!items.length) {
        appendMessage({ system: true, text: "Nenhuma mensagem ainda. Diga olá!" }, true);
      } else {
        items.forEach((m) => appendMessage(m, true));
      }
    });

    setEnabled(isChatEnabled());
  }

  global.GameChat = {
    init,
    onRoomJoined,
    onRoomLeft,
    open: () => setMinimized(false),
    close: () => setMinimized(true),
  };
})(typeof window !== "undefined" ? window : global);
