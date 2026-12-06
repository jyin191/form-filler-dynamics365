async function reportPanelError(error) {
  console.error("Could not open the Form Filler for Dynamics 365 side panel:", error);
  await chrome.action.setBadgeText({ text: "!" });
  await chrome.action.setTitle({ title: "Side panel failed. Reload the extension and check its errors." });
}

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(reportPanelError);
chrome.action.onClicked.addListener((tab) => {
  // Open, rather than toggle: repeated toolbar clicks must not close a running panel.
  chrome.sidePanel.open({ windowId: tab.windowId }).then(async () => {
    await chrome.action.setBadgeText({ text: "" });
    await chrome.action.setTitle({ title: "Form Filler for Dynamics 365" });
  }).catch(reportPanelError);
});
