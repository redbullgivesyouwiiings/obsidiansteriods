/**
 * Main Application Controller for Obsidian Steroids
 * Loaded LAST -- initializes and wires together all modules.
 */
(function () {
  'use strict';

  var NS = (window.ObsidianSteroids = window.ObsidianSteroids || {});

  // ── Constants ──────────────────────────────────────────────

  var AUTOSAVE_INTERVAL = 30000; // 30 seconds
  var MAX_UNDO_STACK = 50;

  // ── App Class ──────────────────────────────────────────────

  class App {
    constructor() {
      // Module references (populated in init)
      this.storage = null;
      this.nodeManager = null;
      this.connectionManager = null;
      this.brainMap = null;
      this.colorCustomizer = null;
      this.imageHandler = null;
      this.excelView = null;
      this.helpPage = null;
      this.search = null;

      // State
      this.activeTab = 'brain-map';
      this.selectedNode = null;
      this.undoStack = [];
      this.redoStack = [];
      this.autosaveTimer = null;
      this.contextMenuEl = null;
      this.modalEl = null;
      this.toastContainer = null;
    }

    // ── Initialization ─────────────────────────────────────

    /**
     * Main entry point. Call once from DOMContentLoaded.
     */
    init() {
      try {
        this._createModules();
        this._loadSavedState();
        this._setupBrainMapEvents();
        this._setupTabs();
        this._setupToolbar();
        this._setupSidebar();
        this._setupSearchBar();
        this._setupKeyboardShortcuts();
        this._setupContextMenu();
        this._setupImportExport();
        this._setupModals();
        this._setupToastContainer();
        this._startAutosave();
        this._initialRender();
        this.showToast('Obsidian Steroids loaded.', 'info');
        console.log('[App] Initialization complete.');
      } catch (err) {
        console.error('[App] Initialization failed:', err);
        this.showToast('Failed to initialize: ' + err.message, 'error');
      }
    }

    /** Step 1-4: Instantiate every module. */
    _createModules() {
      // 1. Storage
      this.storage = new NS.Storage();

      // 2. Node & Connection managers (constructors take options object)
      if (NS.NodeManager) {
        this.nodeManager = new NS.NodeManager({ storage: this.storage });
      }
      if (NS.ConnectionManager) {
        this.connectionManager = new NS.ConnectionManager({
          storage: this.storage,
          nodeManager: this.nodeManager
        });
      }
      // Cross-link nodeManager → connectionManager for cascading deletes
      if (this.nodeManager && this.connectionManager) {
        this.nodeManager.connectionManager = this.connectionManager;
      }

      // 3. BrainMap (canvas) — constructor takes (canvas, storage)
      var canvas = document.getElementById('brain-map-canvas');
      if (NS.BrainMap && canvas) {
        this.brainMap = new NS.BrainMap(canvas, this.storage);
      }

      // 4. Remaining modules (all use no-arg constructors, then init())
      if (NS.ColorCustomizer) {
        this.colorCustomizer = new NS.ColorCustomizer();
        this.colorCustomizer.init();
      }
      if (NS.ImageHandler) {
        this.imageHandler = new NS.ImageHandler();
      }
      if (NS.ExcelView) {
        this.excelView = new NS.ExcelView();
        var excelContainer = document.getElementById('excel-view-container');
        if (excelContainer) this.excelView.init(excelContainer);
      }
      if (NS.HelpPage) {
        this.helpPage = new NS.HelpPage();
        var helpContainer = document.getElementById('help-container');
        if (helpContainer) this.helpPage.init(helpContainer);
      }
      if (NS.Search) {
        this.search = new NS.Search();
        // Initialize search with required references
        var searchInput = document.getElementById('search-input');
        if (searchInput) {
          this.search.init(searchInput, this.brainMap, this.nodeManager);
        }
      }
    }

    // ── BrainMap Event Wiring ─────────────────────────────
    // This is the critical bridge: BrainMap emits events from canvas
    // interactions, and we wire them to NodeManager/ConnectionManager/Sidebar.

    _setupBrainMapEvents() {
      if (!this.brainMap || !this.brainMap.on) return;
      var self = this;

      // Double-click empty canvas → create node at that position
      this.brainMap.on('canvas:dblclick', function (data) {
        self.pushUndo();
        if (self.nodeManager && self.nodeManager.create) {
          var node = self.nodeManager.create({
            x: data.x,
            y: data.y,
            title: 'New Node',
            content: '',
          });
          if (self.brainMap && self.brainMap.addNode) {
            self.brainMap.addNode(node);
          }
          self.selectNode(node);
          self.showToast('Node created.', 'info');
        }
      });

      // Double-click a node → open editor
      this.brainMap.on('node:dblclick', function (node) {
        self.selectNode(node);
        self._openNodeEditor(node);
      });

      // Connection request (user clicked two nodes in connect mode)
      this.brainMap.on('connection:request', function (data) {
        self.pushUndo();
        if (self.connectionManager && self.connectionManager.create) {
          var conn = self.connectionManager.create({
            fromId: data.fromId,
            toId: data.toId,
          });
          if (conn && self.brainMap && self.brainMap.addConnection) {
            self.brainMap.addConnection(conn);
          }
          self.showToast('Connected.', 'info');
        }
        // Switch back to select tool after connecting
        if (self.brainMap && self.brainMap.setTool) {
          self.brainMap.setTool('select');
        }
      });

      // Delete node request (from context menu or keyboard in BrainMap)
      this.brainMap.on('node:delete', function (data) {
        self.pushUndo();
        var nodeId = data.id;

        // Remove connections for this node
        if (self.connectionManager && self.connectionManager.getForNode) {
          var conns = self.connectionManager.getForNode(nodeId) || [];
          conns.forEach(function (conn) {
            if (self.brainMap && self.brainMap.removeConnection) {
              self.brainMap.removeConnection(conn.id);
            }
          });
          if (self.connectionManager.removeForNode) {
            self.connectionManager.removeForNode(nodeId);
          }
        }

        // Remove node
        if (self.nodeManager && self.nodeManager.remove) {
          self.nodeManager.remove(nodeId);
        }
        if (self.brainMap && self.brainMap.removeNode) {
          self.brainMap.removeNode(nodeId);
        }

        if (self.selectedNode && self.selectedNode.id === nodeId) {
          self.selectedNode = null;
          self._updateSidebar();
        }
        self.showToast('Deleted.', 'info');
      });

      // Delete connection request
      this.brainMap.on('connection:delete', function (data) {
        self.pushUndo();
        if (self.connectionManager && self.connectionManager.remove) {
          self.connectionManager.remove(data.id);
        }
        if (self.brainMap && self.brainMap.removeConnection) {
          self.brainMap.removeConnection(data.id);
        }
        self.showToast('Connection removed.', 'info');
      });

      // Node drag end → sync positions back to nodeManager
      this.brainMap.on('node:dragend', function (data) {
        if (!self.nodeManager) return;
        (data.selectedIds || []).forEach(function (nid) {
          var bmNode = self.brainMap.nodes[nid];
          if (bmNode && self.nodeManager.update) {
            self.nodeManager.update(nid, { x: bmNode.x, y: bmNode.y });
          }
        });
      });

      // Node selected event (from panToNode / search)
      this.brainMap.on('node:selected', function (data) {
        var node = self.brainMap.nodes[data.id];
        if (node) {
          self.selectedNode = node;
          self._updateSidebar();
        }
      });

      // Color pick from context menu
      this.brainMap.on('node:colorpick', function (node) {
        self.selectNode(node);
        // Focus the bg color picker in sidebar
        var bgPicker = document.getElementById('node-bg-color');
        if (bgPicker) bgPicker.click();
      });

      // Detect node click for sidebar sync — use mousedown polling
      // BrainMap doesn't emit a select event on single click, so we poll
      this._selectionSyncInterval = setInterval(function () {
        if (!self.brainMap) return;
        var selectedIds = Array.from(self.brainMap.selectedNodeIds);
        var currentId = self.selectedNode ? self.selectedNode.id : null;
        if (selectedIds.length === 1 && selectedIds[0] !== currentId) {
          var node = self.brainMap.nodes[selectedIds[0]];
          if (node) {
            self.selectedNode = node;
            self._updateSidebar();
          }
        } else if (selectedIds.length === 0 && currentId !== null) {
          self.selectedNode = null;
          self._updateSidebar();
        }
      }, 100);
    }

    // ── Saved State ────────────────────────────────────────

    _loadSavedState() {
      if (!this.storage) return;

      var nodesData = this.storage.load('nodes');
      var connectionsData = this.storage.load('connections');
      var settingsData = this.storage.load('settings');
      var colorsData = this.storage.load('customColors');

      if (nodesData && this.nodeManager && this.nodeManager.importNodes) {
        this.nodeManager.importNodes(nodesData);
        // Sync loaded nodes into BrainMap
        this._syncNodesToBrainMap();
      }
      if (
        connectionsData &&
        this.connectionManager &&
        this.connectionManager.importConnections
      ) {
        this.connectionManager.importConnections(connectionsData);
        // Sync loaded connections into BrainMap
        this._syncConnectionsToBrainMap();
      }
      if (settingsData) {
        this._applySettings(settingsData);
      }
      // ColorCustomizer uses its own localStorage, so just re-init
      if (this.colorCustomizer) {
        this.colorCustomizer.loadColors();
      }
    }

    /** Sync all nodes from nodeManager into brainMap. */
    _syncNodesToBrainMap() {
      if (!this.brainMap || !this.nodeManager) return;
      var allNodes = this.nodeManager.getAll();
      if (!allNodes) return;
      allNodes.forEach(function (node) {
        this.brainMap.addNode(node);
      }.bind(this));
    }

    /** Sync all connections from connectionManager into brainMap. */
    _syncConnectionsToBrainMap() {
      if (!this.brainMap || !this.connectionManager) return;
      var allConns = this.connectionManager.getAll();
      if (!allConns) return;
      allConns.forEach(function (conn) {
        this.brainMap.addConnection(conn);
      }.bind(this));
    }

    _applySettings(settings) {
      // Placeholder: apply any persisted settings (theme, zoom level, etc.)
      this.settings = settings || {};
    }

    saveAll() {
      if (!this.storage) return;
      try {
        if (this.nodeManager && this.nodeManager.exportNodes) {
          this.storage.save('nodes', this.nodeManager.exportNodes());
        }
        if (this.connectionManager && this.connectionManager.exportConnections) {
          this.storage.save('connections', this.connectionManager.exportConnections());
        }
        if (this.settings) {
          this.storage.save('settings', this.settings);
        }
        // ColorCustomizer saves to its own localStorage key
        if (this.colorCustomizer) {
          this.colorCustomizer.saveColors();
        }
      } catch (err) {
        console.error('[App] saveAll failed:', err);
        this.showToast('Save failed: ' + err.message, 'error');
      }
    }

    // ── Tabs ───────────────────────────────────────────────

    _setupTabs() {
      var self = this;
      var tabButtons = document.querySelectorAll('[data-tab]');
      tabButtons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          self.switchTab(btn.getAttribute('data-tab'));
        });
      });
    }

    switchTab(tabId) {
      this.activeTab = tabId;

      // Toggle active class on tab buttons
      var tabButtons = document.querySelectorAll('[data-tab]');
      tabButtons.forEach(function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
      });

      // Toggle visibility of tab panels (panel IDs are 'panel-{tabId}')
      var panels = document.querySelectorAll('.tab-panel');
      panels.forEach(function (panel) {
        panel.classList.toggle('active', panel.id === 'panel-' + tabId);
      });

      // Notify modules
      if (tabId === 'brainmap' && this.brainMap && this.brainMap._resizeCanvas) {
        this.brainMap._resizeCanvas();
      }
      if (
        tabId === 'excel' &&
        this.excelView &&
        this.excelView.refresh
      ) {
        this.excelView.refresh();
      }
      if (tabId === 'help' && this.helpPage && this.helpPage.show) {
        this.helpPage.show();
      }
    }

    // ── Floating Toolbar ───────────────────────────────────

    _setupToolbar() {
      var self = this;

      this._bindBtn('btn-add-node', function () {
        self._addNode();
      });
      this._bindBtn('btn-add-connection', function () {
        self._startAddConnection();
      });
      this._bindBtn('btn-delete', function () {
        self._deleteSelected();
      });
      this._bindBtn('btn-zoom-in', function () {
        self._zoom(1);
      });
      this._bindBtn('btn-zoom-out', function () {
        self._zoom(-1);
      });
      this._bindBtn('btn-fit-view', function () {
        self._fitView();
      });
      this._bindBtn('btn-auto-layout', function () {
        self._autoLayout();
      });
      this._bindBtn('btn-export-image', function () {
        self._exportImage();
      });
      this._bindBtn('btn-save', function () {
        self.saveAll();
        self.showToast('Saved.', 'success');
      });
      this._bindBtn('btn-load', function () {
        self._loadSavedState();
        if (self.brainMap && self.brainMap.render) self.brainMap.render();
        self.showToast('Loaded.', 'success');
      });
    }

    /** Safely bind a click listener to an element by id. */
    _bindBtn(id, handler) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('click', handler);
    }

    _addNode() {
      this.pushUndo();
      if (this.nodeManager && this.nodeManager.create) {
        var node = this.nodeManager.create({
          x: Math.round(Math.random() * 400 + 100),
          y: Math.round(Math.random() * 400 + 100),
          title: 'New Node',
          content: '',
        });
        // Also add to BrainMap
        if (this.brainMap && this.brainMap.addNode) {
          this.brainMap.addNode(node);
        }
        if (this.brainMap && this.brainMap.render) this.brainMap.render();
        this.selectNode(node);
        this.showToast('Node added.', 'info');
      }
    }

    _startAddConnection() {
      if (this.brainMap && this.brainMap.setTool) {
        this.brainMap.setTool('connect');
        this.showToast('Click two nodes to connect them.', 'info');
      }
    }

    _deleteSelected() {
      if (!this.selectedNode) {
        this.showToast('Nothing selected.', 'info');
        return;
      }
      this.pushUndo();
      var nodeId = this.selectedNode.id;

      // Remove connections for this node from connectionManager and brainMap
      if (this.connectionManager) {
        if (this.brainMap && this.brainMap.removeConnection) {
          var conns = this.connectionManager.getForNode
            ? this.connectionManager.getForNode(nodeId)
            : [];
          if (conns) {
            conns.forEach(function (conn) {
              this.brainMap.removeConnection(conn.id);
            }.bind(this));
          }
        }
        if (this.connectionManager.removeForNode) {
          this.connectionManager.removeForNode(nodeId);
        }
      }

      // Remove node from nodeManager and brainMap
      if (this.nodeManager && this.nodeManager.remove) {
        this.nodeManager.remove(nodeId);
      }
      if (this.brainMap && this.brainMap.removeNode) {
        this.brainMap.removeNode(nodeId);
      }

      this.selectedNode = null;
      this._updateSidebar();
      if (this.brainMap && this.brainMap.render) this.brainMap.render();
      this.showToast('Deleted.', 'info');
    }

    _zoom(direction) {
      if (this.brainMap) {
        this.brainMap.camera.zoom *= (direction > 0 ? 1.2 : 0.8);
        this.brainMap.camera.zoom = Math.max(0.1, Math.min(5, this.brainMap.camera.zoom));
        this.brainMap.render();
      }
    }

    _fitView() {
      if (this.brainMap && this.brainMap.zoomToFit) {
        this.brainMap.zoomToFit();
      }
    }

    _autoLayout() {
      this.pushUndo();
      if (this.brainMap && this.brainMap.autoLayout) {
        this.brainMap.autoLayout();
        this.showToast('Auto layout applied.', 'info');
      }
    }

    _exportImage() {
      if (this.brainMap && this.brainMap.exportAsImage) {
        var dataUrl = this.brainMap.exportAsImage();
        // Trigger download from the data URL
        var link = document.createElement('a');
        link.download = 'brain-map.png';
        link.href = dataUrl;
        link.click();
        this.showToast('Image exported.', 'success');
      }
    }

    // ── Sidebar (Node Properties) ──────────────────────────

    _setupSidebar() {
      var self = this;
      var sidebar = document.getElementById('sidebar');
      if (!sidebar) return;

      // Title field
      var titleInput = sidebar.querySelector('#node-title');
      if (titleInput) {
        titleInput.addEventListener('input', function () {
          if (self.selectedNode) {
            self.selectedNode.title = titleInput.value;
            // Sync update to brainMap
            if (self.brainMap && self.brainMap.updateNode) {
              self.brainMap.updateNode(self.selectedNode.id, { title: titleInput.value });
            }
            if (self.brainMap && self.brainMap.render) self.brainMap.render();
          }
        });
      }

      // Content field
      var contentInput = sidebar.querySelector('#node-content');
      if (contentInput) {
        contentInput.addEventListener('input', function () {
          if (self.selectedNode) {
            self.selectedNode.content = contentInput.value;
            if (self.brainMap && self.brainMap.updateNode) {
              self.brainMap.updateNode(self.selectedNode.id, { content: contentInput.value });
            }
          }
        });
      }

      // Background color (BrainMap uses 'color' for node fill)
      var bgColor = sidebar.querySelector('#node-bg-color');
      if (bgColor) {
        bgColor.addEventListener('input', function () {
          if (self.selectedNode) {
            self.selectedNode.color = bgColor.value;
            if (self.brainMap && self.brainMap.updateNode) {
              self.brainMap.updateNode(self.selectedNode.id, { color: bgColor.value });
            }
            if (self.brainMap && self.brainMap.render) self.brainMap.render();
          }
        });
      }

      // Text color
      var textColor = sidebar.querySelector('#node-text-color');
      if (textColor) {
        textColor.addEventListener('input', function () {
          if (self.selectedNode) {
            self.selectedNode.textColor = textColor.value;
            if (self.brainMap && self.brainMap.updateNode) {
              self.brainMap.updateNode(self.selectedNode.id, { textColor: textColor.value });
            }
            if (self.brainMap && self.brainMap.render) self.brainMap.render();
          }
        });
      }

      // Border color
      var borderColor = sidebar.querySelector('#node-border-color');
      if (borderColor) {
        borderColor.addEventListener('input', function () {
          if (self.selectedNode) {
            self.selectedNode.borderColor = borderColor.value;
            if (self.brainMap && self.brainMap.updateNode) {
              self.brainMap.updateNode(self.selectedNode.id, { borderColor: borderColor.value });
            }
            if (self.brainMap && self.brainMap.render) self.brainMap.render();
          }
        });
      }

      // Links
      var addLinkBtn = sidebar.querySelector('#btn-add-link');
      if (addLinkBtn) {
        addLinkBtn.addEventListener('click', function () {
          if (!self.selectedNode) return;
          var url = prompt('Enter URL:');
          if (url) {
            self.selectedNode.links = self.selectedNode.links || [];
            self.selectedNode.links.push(url);
            self._updateSidebar();
          }
        });
      }

      // Image upload
      var imgInput = sidebar.querySelector('#node-image-upload');
      if (imgInput) {
        imgInput.addEventListener('change', function () {
          if (!self.selectedNode || !imgInput.files[0]) return;
          if (self.imageHandler && self.imageHandler.attachImage) {
            self.imageHandler
              .attachImage(self.selectedNode.id, imgInput.files[0])
              .then(function (imgData) {
                self.selectedNode.image = imgData.base64;
                if (self.brainMap && self.brainMap.updateNode) {
                  self.brainMap.updateNode(self.selectedNode.id, { image: imgData.base64 });
                }
                if (self.brainMap && self.brainMap.render)
                  self.brainMap.render();
              })
              .catch(function (err) {
                self.showToast('Image error: ' + err.message, 'error');
              });
          }
        });
      }

      // Tags
      var tagInput = sidebar.querySelector('#node-tags');
      if (tagInput) {
        tagInput.addEventListener('change', function () {
          if (self.selectedNode) {
            self.selectedNode.tags = tagInput.value
              .split(',')
              .map(function (t) {
                return t.trim();
              })
              .filter(Boolean);
            if (self.brainMap && self.brainMap.updateNode) {
              self.brainMap.updateNode(self.selectedNode.id, { tags: self.selectedNode.tags });
            }
          }
        });
      }
    }

    selectNode(node) {
      this.selectedNode = node || null;
      this._updateSidebar();
      // Use BrainMap's selectedNodeIds Set directly
      if (this.brainMap && this.brainMap.selectedNodeIds) {
        this.brainMap.selectedNodeIds.clear();
        if (node) this.brainMap.selectedNodeIds.add(node.id);
        this.brainMap.render();
      }
    }

    _updateSidebar() {
      var sidebar = document.getElementById('sidebar');
      if (!sidebar) return;

      var node = this.selectedNode;
      var empty = !node;

      var titleInput = sidebar.querySelector('#node-title');
      var contentInput = sidebar.querySelector('#node-content');
      var bgColor = sidebar.querySelector('#node-bg-color');
      var textColor = sidebar.querySelector('#node-text-color');
      var borderColor = sidebar.querySelector('#node-border-color');
      var tagInput = sidebar.querySelector('#node-tags');
      var linksContainer = sidebar.querySelector('#node-links-list');

      if (titleInput) {
        titleInput.value = empty ? '' : node.title || '';
        titleInput.disabled = empty;
      }
      if (contentInput) {
        contentInput.value = empty ? '' : node.content || '';
        contentInput.disabled = empty;
      }
      if (bgColor) {
        bgColor.value = empty ? '#7c3aed' : node.color || '#7c3aed';
        bgColor.disabled = empty;
      }
      if (textColor) {
        textColor.value = empty ? '#ffffff' : node.textColor || '#ffffff';
        textColor.disabled = empty;
      }
      if (borderColor) {
        borderColor.value = empty ? '#6d28d9' : node.borderColor || '#6d28d9';
        borderColor.disabled = empty;
      }
      if (tagInput) {
        tagInput.value = empty ? '' : (node.tags || []).join(', ');
        tagInput.disabled = empty;
      }
      if (linksContainer) {
        linksContainer.innerHTML = '';
        if (!empty && node.links) {
          node.links.forEach(function (url, idx) {
            var li = document.createElement('li');
            var a = document.createElement('a');
            a.href = url;
            a.target = '_blank';
            a.rel = 'noopener';
            a.textContent = url;
            li.appendChild(a);

            var removeBtn = document.createElement('button');
            removeBtn.textContent = '\u00D7';
            removeBtn.className = 'link-remove';
            removeBtn.addEventListener('click', function () {
              node.links.splice(idx, 1);
              this._updateSidebar();
            }.bind(this));
            li.appendChild(removeBtn);

            linksContainer.appendChild(li);
          }.bind(this));
        }
      }

      sidebar.classList.toggle('has-selection', !empty);

      // Toggle sidebar empty / editor sections
      var emptyEl = document.getElementById('sidebarEmpty');
      var editorEl = document.getElementById('sidebarEditor');
      if (emptyEl) emptyEl.style.display = empty ? 'flex' : 'none';
      if (editorEl) editorEl.style.display = empty ? 'none' : 'block';
    }

    // ── Search Bar ─────────────────────────────────────────

    _setupSearchBar() {
      // The Search module binds its own debounced input handler, dropdown,
      // and keyboard navigation via search.init().  We only need a fallback
      // if the Search module is not loaded.
      var self = this;
      var input = document.getElementById('search-input');
      if (!input) return;

      if (!this.search) {
        // Lightweight fallback when Search module is missing
        input.addEventListener('input', function () {
          var query = input.value.trim();
          var container = document.getElementById('search-results');
          if (!container) return;
          container.innerHTML = '';
          if (!query || !self.nodeManager || !self.nodeManager.search) return;
          var results = self.nodeManager.search(query);
          self._renderSearchResults(results);
        });
      }
    }

    _renderSearchResults(results) {
      var container = document.getElementById('search-results');
      if (!container) return;
      container.innerHTML = '';
      var self = this;

      if (!results || results.length === 0) {
        container.innerHTML = '<div class="no-results">No results found.</div>';
        return;
      }

      results.forEach(function (node) {
        var li = document.createElement('div');
        li.className = 'search-result-item';
        li.textContent = node.title || 'Untitled';
        li.addEventListener('click', function () {
          self.selectNode(node);
          self._panToNode(node);
          container.innerHTML = '';
        });
        container.appendChild(li);
      });
    }

    /** Pan the brain map camera to center on a node. */
    _panToNode(node) {
      if (!this.brainMap || !node) return;
      // BrainMap stores nodes as an object keyed by id
      var bmNode = this.brainMap.nodes ? this.brainMap.nodes[node.id] : null;
      if (bmNode) {
        // Center camera on the node
        this.brainMap.camera.x = bmNode.x - this.brainMap.canvasWidth / 2;
        this.brainMap.camera.y = bmNode.y - this.brainMap.canvasHeight / 2;
        this.brainMap.camera.zoom = Math.max(1, this.brainMap.camera.zoom);
        this.brainMap.render();
      }
    }

    _clearSearchResults() {
      var container = document.getElementById('search-results');
      if (container) container.innerHTML = '';
    }

    // ── Keyboard Shortcuts ─────────────────────────────────

    _setupKeyboardShortcuts() {
      var self = this;
      document.addEventListener('keydown', function (e) {
        // Ignore when typing in inputs
        var tag = (e.target.tagName || '').toLowerCase();
        var isInput = tag === 'input' || tag === 'textarea' || tag === 'select';

        if (e.ctrlKey || e.metaKey) {
          switch (e.key.toLowerCase()) {
            case 's':
              e.preventDefault();
              self.saveAll();
              self.showToast('Saved.', 'success');
              break;
            case 'z':
              if (e.shiftKey) {
                e.preventDefault();
                self.redo();
              } else {
                e.preventDefault();
                self.undo();
              }
              break;
            case 'n':
              if (!isInput) {
                e.preventDefault();
                self._addNode();
              }
              break;
            case 'f':
              if (!isInput) {
                e.preventDefault();
                var searchInput = document.getElementById('search-input');
                if (searchInput) searchInput.focus();
              }
              break;
          }
        }

        if (!isInput) {
          if (e.key === 'Delete' || e.key === 'Backspace') {
            self._deleteSelected();
          }
          if (e.key === 'Escape') {
            self.hideModal();
            self._hideContextMenu();
            self.selectNode(null);
          }
        }
      });
    }

    // ── Context Menu ───────────────────────────────────────

    _setupContextMenu() {
      // BrainMap handles its own context menu natively on the canvas.
      // We only store a reference for the hideContextMenu escape-key handler.
      this.contextMenuEl = null;

      // Hide the static HTML context menu (it's a leftover, BrainMap creates its own)
      var staticMenu = document.getElementById('context-menu');
      if (staticMenu) staticMenu.style.display = 'none';
    }

    _buildContextMenuItems(event) {
      var self = this;
      var items = [
        {
          label: 'Add Node Here',
          icon: '+',
          action: function () {
            self.pushUndo();
            if (self.nodeManager && self.nodeManager.create) {
              var rect = document
                .getElementById('brain-map-canvas')
                .getBoundingClientRect();
              // Convert screen coords to world coords if possible
              var wx = event.clientX - rect.left;
              var wy = event.clientY - rect.top;
              if (self.brainMap && self.brainMap.screenToWorld) {
                var world = self.brainMap.screenToWorld(wx, wy);
                wx = world.x || world[0] || wx;
                wy = world.y || world[1] || wy;
              }
              var node = self.nodeManager.create({
                x: wx,
                y: wy,
                title: 'New Node',
                content: '',
              });
              if (self.brainMap && self.brainMap.addNode) {
                self.brainMap.addNode(node);
              }
              if (self.brainMap && self.brainMap.render) self.brainMap.render();
              self.selectNode(node);
            }
          },
        },
        {
          label: 'Fit View',
          icon: '\u2922',
          action: function () {
            self._fitView();
          },
        },
        {
          label: 'Auto Layout',
          icon: '\u2263',
          action: function () {
            self._autoLayout();
          },
        },
      ];

      if (this.selectedNode) {
        items.unshift(
          {
            label: 'Edit Node',
            icon: '\u270E',
            action: function () {
              self._openNodeEditor(self.selectedNode);
            },
          },
          {
            label: 'Delete Node',
            icon: '\u2716',
            action: function () {
              self._deleteSelected();
            },
          },
          { label: '---' } // separator
        );
      }

      return items;
    }

    /**
     * Show a context menu at the given position.
     * @param {number} x - clientX
     * @param {number} y - clientY
     * @param {Array<{label:string, action?:Function, icon?:string, disabled?:boolean}>} items
     */
    showContextMenu(x, y, items) {
      var menu = this.contextMenuEl;
      if (!menu) return;
      menu.innerHTML = '';

      items.forEach(function (item) {
        if (item.label === '---') {
          var sep = document.createElement('div');
          sep.className = 'context-menu-separator';
          menu.appendChild(sep);
          return;
        }
        var btn = document.createElement('button');
        btn.className = 'context-menu-item';
        if (item.disabled) btn.disabled = true;
        btn.innerHTML =
          (item.icon ? '<span class="icon">' + item.icon + '</span>' : '') +
          '<span>' +
          item.label +
          '</span>';
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          menu.style.display = 'none';
          if (item.action) item.action();
        });
        menu.appendChild(btn);
      });

      // Position, keeping on-screen
      menu.style.display = 'block';
      var mw = menu.offsetWidth;
      var mh = menu.offsetHeight;
      var left = x + mw > window.innerWidth ? x - mw : x;
      var top = y + mh > window.innerHeight ? y - mh : y;
      menu.style.left = Math.max(0, left) + 'px';
      menu.style.top = Math.max(0, top) + 'px';
    }

    _hideContextMenu() {
      if (this.contextMenuEl) this.contextMenuEl.style.display = 'none';
    }

    // ── Import / Export Buttons ─────────────────────────────

    _setupImportExport() {
      var self = this;

      this._bindBtn('btn-export-json', function () {
        self.storage.exportToFile();
        self.showToast('Data exported.', 'success');
      });

      this._bindBtn('btn-import-json', function () {
        // Create a hidden file input and trigger it
        var input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.addEventListener('change', function () {
          if (input.files[0]) {
            self.storage.importFromFile(input.files[0]).then(function (result) {
              if (result.success) {
                self._loadSavedState();
                if (self.brainMap && self.brainMap.render) self.brainMap.render();
                self.showToast('Data imported successfully.', 'success');
              } else {
                self.showToast('Import failed: ' + result.error, 'error');
              }
            });
          }
        });
        input.click();
      });
    }

    // ── Modals ─────────────────────────────────────────────

    _setupModals() {
      // Create modal overlay once
      this.modalEl = document.createElement('div');
      this.modalEl.className = 'modal-overlay';
      this.modalEl.style.display = 'none';

      var modalContent = document.createElement('div');
      modalContent.className = 'modal-content';
      this.modalEl.appendChild(modalContent);

      var self = this;
      this.modalEl.addEventListener('click', function (e) {
        if (e.target === self.modalEl) self.hideModal();
      });

      document.body.appendChild(this.modalEl);
    }

    /**
     * Show a modal with the given content.
     * @param {string|HTMLElement} content - HTML string or DOM element
     */
    showModal(content) {
      if (!this.modalEl) return;
      var inner = this.modalEl.querySelector('.modal-content');
      if (typeof content === 'string') {
        inner.innerHTML = content;
      } else {
        inner.innerHTML = '';
        inner.appendChild(content);
      }
      this.modalEl.style.display = 'flex';
    }

    hideModal() {
      if (this.modalEl) this.modalEl.style.display = 'none';
    }

    _openNodeEditor(node) {
      if (!node) return;
      var self = this;

      var form = document.createElement('div');
      form.className = 'node-editor-modal';
      form.innerHTML =
        '<h3>Edit Node</h3>' +
        '<label>Title<input type="text" id="modal-node-title" value="' +
        (node.title || '').replace(/"/g, '&quot;') +
        '"/></label>' +
        '<label>Content<textarea id="modal-node-content" rows="6">' +
        (node.content || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;') +
        '</textarea></label>' +
        '<div class="modal-actions">' +
        '<button id="modal-save-btn">Save</button>' +
        '<button id="modal-cancel-btn">Cancel</button>' +
        '</div>';

      this.showModal(form);

      document
        .getElementById('modal-save-btn')
        .addEventListener('click', function () {
          self.pushUndo();
          node.title = document.getElementById('modal-node-title').value;
          node.content = document.getElementById('modal-node-content').value;
          // Sync update to brainMap
          if (self.brainMap && self.brainMap.updateNode) {
            self.brainMap.updateNode(node.id, { title: node.title, content: node.content });
          }
          self._updateSidebar();
          if (self.brainMap && self.brainMap.render) self.brainMap.render();
          self.hideModal();
        });

      document
        .getElementById('modal-cancel-btn')
        .addEventListener('click', function () {
          self.hideModal();
        });
    }

    // ── Toast Notifications ────────────────────────────────

    _setupToastContainer() {
      this.toastContainer = document.getElementById('toast-container');
      if (!this.toastContainer) {
        this.toastContainer = document.createElement('div');
        this.toastContainer.id = 'toast-container';
        this.toastContainer.className = 'toast-container';
        document.body.appendChild(this.toastContainer);
      }
    }

    /**
     * Show a toast notification.
     * @param {string} message
     * @param {'success'|'error'|'info'} type
     * @param {number} [duration=3000] milliseconds
     */
    showToast(message, type, duration) {
      type = type || 'info';
      duration = duration || 3000;
      if (!this.toastContainer) this._setupToastContainer();

      var toast = document.createElement('div');
      toast.className = 'toast toast-' + type;
      toast.textContent = message;
      this.toastContainer.appendChild(toast);

      // Trigger reflow for CSS transition
      toast.offsetHeight; // eslint-disable-line no-unused-expressions
      toast.classList.add('toast-visible');

      setTimeout(function () {
        toast.classList.remove('toast-visible');
        toast.addEventListener('transitionend', function () {
          if (toast.parentNode) toast.parentNode.removeChild(toast);
        });
        // Fallback removal
        setTimeout(function () {
          if (toast.parentNode) toast.parentNode.removeChild(toast);
        }, 500);
      }, duration);
    }

    // ── Undo / Redo ────────────────────────────────────────

    pushUndo() {
      var snapshot = this._takeSnapshot();
      if (snapshot) {
        this.undoStack.push(snapshot);
        if (this.undoStack.length > MAX_UNDO_STACK) {
          this.undoStack.shift();
        }
        // Any new action clears the redo stack
        this.redoStack = [];
      }
    }

    undo() {
      if (this.undoStack.length === 0) {
        this.showToast('Nothing to undo.', 'info');
        return;
      }
      var currentSnapshot = this._takeSnapshot();
      if (currentSnapshot) this.redoStack.push(currentSnapshot);

      var snapshot = this.undoStack.pop();
      this._restoreSnapshot(snapshot);
      this.showToast('Undo.', 'info');
    }

    redo() {
      if (this.redoStack.length === 0) {
        this.showToast('Nothing to redo.', 'info');
        return;
      }
      var currentSnapshot = this._takeSnapshot();
      if (currentSnapshot) this.undoStack.push(currentSnapshot);

      var snapshot = this.redoStack.pop();
      this._restoreSnapshot(snapshot);
      this.showToast('Redo.', 'info');
    }

    _takeSnapshot() {
      var snap = {};
      if (this.nodeManager && this.nodeManager.exportNodes) {
        snap.nodes = JSON.parse(JSON.stringify(this.nodeManager.exportNodes()));
      }
      if (this.connectionManager && this.connectionManager.exportConnections) {
        snap.connections = JSON.parse(
          JSON.stringify(this.connectionManager.exportConnections())
        );
      }
      return snap;
    }

    _restoreSnapshot(snapshot) {
      if (!snapshot) return;
      if (
        snapshot.nodes &&
        this.nodeManager &&
        this.nodeManager.importNodes
      ) {
        this.nodeManager.importNodes(snapshot.nodes);
        this._syncNodesToBrainMap();
      }
      if (
        snapshot.connections &&
        this.connectionManager &&
        this.connectionManager.importConnections
      ) {
        this.connectionManager.importConnections(snapshot.connections);
        this._syncConnectionsToBrainMap();
      }
      this.selectedNode = null;
      this._updateSidebar();
      if (this.brainMap && this.brainMap.render) this.brainMap.render();
    }

    // ── Autosave ───────────────────────────────────────────

    _startAutosave() {
      var self = this;
      this.autosaveTimer = setInterval(function () {
        self.saveAll();
      }, AUTOSAVE_INTERVAL);
    }

    stopAutosave() {
      if (this.autosaveTimer) {
        clearInterval(this.autosaveTimer);
        this.autosaveTimer = null;
      }
    }

    // ── Initial Render ─────────────────────────────────────

    _initialRender() {
      if (this.brainMap && this.brainMap.render) {
        this.brainMap.render();
      }
      this._updateSidebar();
    }
  }

  // ── Bootstrap ──────────────────────────────────────────────

  NS.App = App;

  document.addEventListener('DOMContentLoaded', function () {
    var app = new App();
    app.init();
    NS.app = app; // expose running instance
  });
})();
