// Tells the open OperionOS page that the extension is here, so nothing is announced twice.
const mark = (me) => (document.documentElement.dataset.extension = me ? "on" : "idle");
chrome.storage.local.get("me").then(({ me }) => mark(me));
chrome.storage.onChanged.addListener((changes) => "me" in changes && mark(changes.me.newValue));
