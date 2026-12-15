// ============================================================
// FILE: tabs.js
// What this file does: manages the tabs (one per AI agent),
// each with its own isolated sign-in.
// ============================================================

// ---------- SECTION: SETUP ----------
const { WebContentsView, shell, Menu } = require('electron');
const path = require('path');

// ---------- SECTION: TAB MANAGER ----------
class TabManager {

  // ----- Constructor: runs once when the app starts -----
  // position: 'right' (default), 'left', or 'top' — where the tab bar sits.
  constructor(win, { sidebarWidth = 200, position = 'right' } = {}) {
    this.win = win;
    this.sidebarWidth = sidebarWidth;  // sidebar width (left/right) or bar height (top)
    this.position = position;

    this.tabs = new Map();         // tabId -> { view, partition }
    this.activeId = null;

    win.on('resize', () => this.layout());
  }

  // ----- Sidebar width: called when you drag the resize handle -----
  setSidebarWidth(w) {
    this.sidebarWidth = w;
    this.layout();
  }

  // ----- Sidebar position: right, left, or top -----
  setSidebarPosition(pos) {
    this.position = pos;
    this.layout();
  }

  // ----- Create a tab: makes a new view with its own sign-in -----
  createTab(id, url) {
    // Unique partition per tab *instance*, not per site.
    const partition = `persist:tab-${id}`;

    const view = new WebContentsView({
      webPreferences: {
        partition,                  // isolated cookies, localStorage, IndexedDB, cache
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: true,           // red squiggles + suggestions in every tab
        preload: path.join(__dirname, 'preload.js'),
      },
    });

    // ----- Spell checker: English (US) for this tab -----
    // Each tab has its own partition/session, so set the
    // language per tab. Muse, GRACE, guests, custom tabs —
    // every tab view created here gets it.
    view.webContents.session.setSpellCheckerLanguages(['en-US']);

    // ----- Auth domains: sites allowed to open inside the app -----
    const AUTH_DOMAINS = [
      'https://accounts.google.com',
      'https://github.com',
      'https://appleid.apple.com',
      'https://login.microsoftonline.com',
      'https://www.facebook.com',
      'https://facebook.com',
      'https://x.com',
      'https://twitter.com',
    ];

    // ----- New windows: allow the tab's own site + auth sites, send the rest to the browser -----
    // The tab's own origin (e.g. https://claude.ai) is allowed so its own links stay in-app.
    // Local tabs (e.g. GRACE) load a file inside the app — no origin to allow.
    const isLocal = !/^https?:\/\//i.test(url);
    const tabOrigin = isLocal ? null : new URL(url).origin;
    view.webContents.setWindowOpenHandler(({ url: newUrl }) => {
      if ((tabOrigin && newUrl.startsWith(tabOrigin)) || AUTH_DOMAINS.some((d) => newUrl.startsWith(d))) {
        return { action: 'allow' };
      }
      shell.openExternal(newUrl);
      return { action: 'deny' };
    });

    // ----- Right-click menu -----
    // On a flagged word: spelling suggestions + Add to dictionary
    // at the top. Underneath: Copy / Paste / Refresh / Select All,
    // then Close Tab. Refresh sits above Select All, away from
    // Close Tab, so a slip doesn't close the tab (John, 2026-11-30).
    view.webContents.on('context-menu', (event, params) => {
      const template = [];

      // ----- Spelling: only when the word under the cursor is flagged -----
      if (params.misspelledWord) {
        const suggestions = params.dictionarySuggestions || [];

        // One menu item per suggestion; clicking fixes the word.
        suggestions.forEach((suggestion) => {
          template.push({
            label: suggestion,
            click: () => view.webContents.replaceMisspelling(suggestion),
          });
        });

        // No suggestions to offer — say so, disabled.
        if (suggestions.length === 0) {
          template.push({
            label: 'No suggestions',
            enabled: false,
          });
        }

        // Learn this word (names and such) so it stops flagging.
        // The custom dictionary lives in this tab's session,
        // the same isolation as its cookies and sign-in.
        template.push({
          label: 'Add to dictionary',
          click: () => view.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord),
        });

        template.push({
          type: 'separator',
        });
      }

      // ----- Edit + page + tab actions (always shown) -----
      template.push({
        label: 'Copy',
        role: 'copy',
        enabled: params.editFlags.canCopy,
      });
      template.push({
        label: 'Paste',
        role: 'paste',
        enabled: params.editFlags.canPaste,
      });
      template.push({
        label: 'Refresh',
        click: () => view.webContents.reload(),
      });
      template.push({
        label: 'Select All',
        role: 'selectAll',
      });
      template.push({
        type: 'separator',
      });
      template.push({
        label: 'Close Tab',
        click: () => this.closeTab(id),
      });

      const menu = Menu.buildFromTemplate(template);
      menu.popup();
    });

    if (isLocal) {
      view.webContents.loadFile(path.join(__dirname, url));
    } else {
      view.webContents.loadURL(url);
    }
    this.tabs.set(id, { view, partition });
    this.switchTo(id);
    return view;
  }

  // ----- Switch tabs: hides the old one, shows the new one -----
  switchTo(id) {
    const next = this.tabs.get(id);
    if (!next) return;

    // Hide the current tab but keep it alive; don't destroy it.
    if (this.activeId && this.tabs.has(this.activeId)) {
      this.tabs.get(this.activeId).view.setVisible(false);
    }

    // addChildView on an existing child just reorders it to the top.
    this.win.contentView.addChildView(next.view);
    next.view.setVisible(true);
    this.activeId = id;
    this.layout();
    next.view.webContents.focus();
  }

  // ----- Layout: sizes the active view around the tab bar -----
  layout() {
    const active = this.tabs.get(this.activeId);
    if (!active) return;
    const { width, height } = this.win.getContentBounds();
    if (this.position === 'top') {
      // Tab bar is a horizontal strip across the top.
      const barHeight = 40;
      active.view.setBounds({ x: 0, y: barHeight, width, height: height - barHeight });
    } else if (this.position === 'left') {
      active.view.setBounds({
        x: this.sidebarWidth,
        y: 0,
        width: width - this.sidebarWidth,
        height,
      });
    } else {
      // Right (default): bar on the right, view on the left.
      active.view.setBounds({
        x: 0,
        y: 0,
        width: width - this.sidebarWidth,
        height,
      });
    }
  }

  // ----- Close a tab -----
  closeTab(id) {
    const tab = this.tabs.get(id);
    if (!tab) return;
    this.win.contentView.removeChildView(tab.view);
    tab.view.webContents.close();   // views are not GC'd automatically
    this.tabs.delete(id);
    if (this.activeId === id) {
      this.activeId = null;
      const [nextId] = this.tabs.keys();
      if (nextId) this.switchTo(nextId);
    }
  }

  // ----- Open tab ids: which tabs are still open (for saving) -----
  getOpenTabIds() {
    return Array.from(this.tabs.keys());
  }

  // ----- Clear tab data: "Sign out and wipe this tab's data" -----
  async clearTabData(id) {
    const tab = this.tabs.get(id);
    if (!tab) return;
    const ses = tab.view.webContents.session;
    await ses.clearStorageData();   // cookies, localStorage, IndexedDB, etc.
    await ses.clearCache();
  }
}

// ---------- SECTION: EXPORTS ----------
module.exports = { TabManager };
