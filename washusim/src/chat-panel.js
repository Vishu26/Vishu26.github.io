import {chatRadius} from "./multiplayer.js";

export function nearbyChat(root, {send, onOpen, returnFocus}) {
  const find = id => root.querySelector(`#chat-${id}`);
  const panel = find("panel"), toggle = find("toggle"), input = find("text");
  const log = find("log"), preview = find("preview"), feedback = find("feedback");
  let previewTimer, session = 0, pending = false;
  find("range").textContent = `Within ${chatRadius} m`;
  function clearPreview() {
    clearTimeout(previewTimer);
    preview.hidden = true;
    preview.textContent = "";
  }
  function open() {
    clearPreview();
    panel.hidden = false;
    toggle.setAttribute("aria-expanded","true");
    onOpen();
    log.scrollTop = log.scrollHeight;
    input.focus({preventScroll:true});
  }
  function close(focus = true) {
    if (panel.hidden) return;
    panel.hidden = true;
    feedback.textContent = "";
    toggle.setAttribute("aria-expanded","false");
    if (focus) returnFocus();
  }
  function message(name, text) {
    const row = document.createElement("p"), speaker = document.createElement("strong");
    speaker.textContent = name;
    row.append(speaker, `  ${text}`);
    if (log.childElementCount >= 32) log.firstElementChild.remove();
    log.append(row);
    if (panel.hidden) {
      clearPreview();
      preview.textContent = `${name} · ${text}`;
      preview.hidden = false;
      previewTimer = setTimeout(clearPreview, 6000);
    } else log.scrollTop = log.scrollHeight;
  }
  toggle.onclick = () => panel.hidden ? open() : close();
  find("close").onclick = () => close();
  find("form").onsubmit = async event => {
    event.preventDefault();
    const text = input.value.trim(), current = session;
    if (!text || pending) return;
    pending = true;
    let result;
    try { result = await send(text); } catch { result = "offline"; }
    if (current !== session) return;
    pending = false;
    if (result === "sent") {
      message("You",text);
      if (input.value.trim() === text) input.value = "";
      feedback.textContent = "";
    } else {
      feedback.textContent = {
        alone:`No players within ${chatRadius} m can receive this yet.`,
        wait:"Give it a moment, then send again.",
        offline:"Chat is offline. Try again when connected.",
        empty:"Enter a message of up to 160 characters.",
      }[result];
    }
    if (!panel.hidden) input.focus({preventScroll:true});
  };
  return {
    open, close, message,
    get isOpen() { return !panel.hidden; },
    reset() {
      session++;
      pending = false;
      close(false);
      clearPreview();
      input.value = "";
      log.replaceChildren();
    },
  };
}
