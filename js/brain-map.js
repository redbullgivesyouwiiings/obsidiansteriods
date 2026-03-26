/**
 * BrainMap - Main canvas engine for the mind mapping tool.
 * Renders nodes, connections, handles pan/zoom/drag, minimap, force layout, etc.
 */
(function () {
  'use strict';

  window.ObsidianSteroids = window.ObsidianSteroids || {};

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  function generateId() {
    return 'bm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function distance(x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function pointInRect(px, py, rx, ry, rw, rh) {
    return px >= rx && px <= rx + rw && py >= ry && py <= ry + rh;
  }

  function bezierPoint(t, p0, p1, p2, p3) {
    var u = 1 - t;
    return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
  }

  // ---------------------------------------------------------------------------
  // BrainMap Class
  // ---------------------------------------------------------------------------

  function BrainMap(canvas, storage) {
    if (!canvas || canvas.tagName !== 'CANVAS') {
      throw new Error('BrainMap requires a <canvas> element.');
    }

    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.storage = storage || null;

    // Camera / viewport
    this.camera = { x: 0, y: 0, zoom: 1 };
    this.MIN_ZOOM = 0.1;
    this.MAX_ZOOM = 5;

    // Data
    this.nodes = {};
    this.connections = {};

    // Interaction state
    this.tool = 'select'; // 'select' | 'connect' | 'pan'
    this.selectedNodeIds = new Set();
    this.selectedConnectionIds = new Set();
    this.hoveredNodeId = null;
    this.hoveredConnectionId = null;

    this._dragging = false;
    this._dragTarget = null; // null = panning, nodeId = dragging node
    this._dragStart = { x: 0, y: 0 };
    this._dragOffsets = {}; // for multi-select drag
    this._panning = false;
    this._panStart = { x: 0, y: 0 };
    this._panCameraStart = { x: 0, y: 0 };

    // Connection creation
    this._connectSource = null;

    // Animation
    this._animationTargets = {}; // id -> { x, y }
    this._animating = false;
    this._animationProgress = 0;

    // Context menu
    this._contextMenu = null;

    // Force layout
    this._forceLayoutActive = false;
    this._forceLayoutRAF = null;

    // Minimap
    this.minimapSize = { width: 200, height: 140 };
    this.minimapPadding = 10;
    this.showMinimap = true;

    // Grid
    this.showGrid = true;
    this.gridSpacing = 30;

    // DPI
    this.dpr = window.devicePixelRatio || 1;

    // Event listeners
    this._listeners = {};

    // Bind and attach DOM events
    this._boundHandlers = {
      mousedown: this._onMouseDown.bind(this),
      mousemove: this._onMouseMove.bind(this),
      mouseup: this._onMouseUp.bind(this),
      wheel: this._onWheel.bind(this),
      dblclick: this._onDblClick.bind(this),
      contextmenu: this._onContextMenu.bind(this),
      keydown: this._onKeyDown.bind(this),
      resize: this._onResize.bind(this)
    };

    this.canvas.addEventListener('mousedown', this._boundHandlers.mousedown);
    this.canvas.addEventListener('mousemove', this._boundHandlers.mousemove);
    this.canvas.addEventListener('mouseup', this._boundHandlers.mouseup);
    this.canvas.addEventListener('wheel', this._boundHandlers.wheel, { passive: false });
    this.canvas.addEventListener('dblclick', this._boundHandlers.dblclick);
    this.canvas.addEventListener('contextmenu', this._boundHandlers.contextmenu);
    document.addEventListener('keydown', this._boundHandlers.keydown);
    window.addEventListener('resize', this._boundHandlers.resize);

    // Make canvas focusable
    this.canvas.setAttribute('tabindex', '0');

    this._resizeCanvas();
    this._startRenderLoop();
  }

  // ---------------------------------------------------------------------------
  // Event emitter
  // ---------------------------------------------------------------------------

  BrainMap.prototype.on = function (event, fn) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(fn);
  };

  BrainMap.prototype.off = function (event, fn) {
    var arr = this._listeners[event];
    if (!arr) return;
    this._listeners[event] = arr.filter(function (f) { return f !== fn; });
  };

  BrainMap.prototype._emit = function (event, data) {
    var arr = this._listeners[event];
    if (!arr) return;
    for (var i = 0; i < arr.length; i++) {
      arr[i](data);
    }
  };

  // ---------------------------------------------------------------------------
  // Canvas sizing (High-DPI)
  // ---------------------------------------------------------------------------

  BrainMap.prototype._resizeCanvas = function () {
    this.dpr = window.devicePixelRatio || 1;
    var rect = this.canvas.getBoundingClientRect();
    this.canvas.width = rect.width * this.dpr;
    this.canvas.height = rect.height * this.dpr;
    this.canvasWidth = rect.width;
    this.canvasHeight = rect.height;
  };

  BrainMap.prototype._onResize = function () {
    this._resizeCanvas();
  };

  // ---------------------------------------------------------------------------
  // Coordinate transforms
  // ---------------------------------------------------------------------------

  BrainMap.prototype.screenToWorld = function (sx, sy) {
    return {
      x: (sx - this.canvasWidth / 2) / this.camera.zoom + this.camera.x,
      y: (sy - this.canvasHeight / 2) / this.camera.zoom + this.camera.y
    };
  };

  BrainMap.prototype.worldToScreen = function (wx, wy) {
    return {
      x: (wx - this.camera.x) * this.camera.zoom + this.canvasWidth / 2,
      y: (wy - this.camera.y) * this.camera.zoom + this.canvasHeight / 2
    };
  };

  // ---------------------------------------------------------------------------
  // Node CRUD
  // ---------------------------------------------------------------------------

  BrainMap.prototype.addNode = function (node) {
    if (!node.id) node.id = generateId();
    var defaults = {
      x: 0, y: 0, width: 160, height: 60,
      title: 'New Node', content: '', color: '#7c3aed',
      borderColor: '#6d28d9', textColor: '#ffffff', fontSize: 14,
      shape: 'roundrect', image: null, links: [], tags: []
    };
    for (var k in defaults) {
      if (node[k] === undefined) node[k] = defaults[k];
    }
    this.nodes[node.id] = node;
    this._emit('node:add', node);
    return node;
  };

  BrainMap.prototype.removeNode = function (id) {
    var node = this.nodes[id];
    if (!node) return;
    delete this.nodes[id];
    this.selectedNodeIds.delete(id);
    this._emit('node:remove', { id: id, node: node });
  };

  BrainMap.prototype.updateNode = function (id, props) {
    var node = this.nodes[id];
    if (!node) return null;
    for (var k in props) {
      node[k] = props[k];
    }
    this._emit('node:update', node);
    return node;
  };

  // ---------------------------------------------------------------------------
  // Connection CRUD
  // ---------------------------------------------------------------------------

  BrainMap.prototype.addConnection = function (conn) {
    if (!conn.id) conn.id = generateId();
    var defaults = {
      fromId: null, toId: null, color: '#8b5cf6', width: 2,
      style: 'solid', label: '', labelColor: '#5b5682', animated: false
    };
    for (var k in defaults) {
      if (conn[k] === undefined) conn[k] = defaults[k];
    }
    this.connections[conn.id] = conn;
    this._emit('connection:add', conn);
    return conn;
  };

  BrainMap.prototype.removeConnection = function (id) {
    var conn = this.connections[id];
    if (!conn) return;
    delete this.connections[id];
    this.selectedConnectionIds.delete(id);
    this._emit('connection:remove', { id: id, connection: conn });
  };

  BrainMap.prototype.updateConnection = function (id, props) {
    var conn = this.connections[id];
    if (!conn) return null;
    for (var k in props) {
      conn[k] = props[k];
    }
    this._emit('connection:update', conn);
    return conn;
  };

  // ---------------------------------------------------------------------------
  // Hit testing
  // ---------------------------------------------------------------------------

  BrainMap.prototype.getNodeAt = function (wx, wy) {
    var ids = Object.keys(this.nodes);
    for (var i = ids.length - 1; i >= 0; i--) {
      var n = this.nodes[ids[i]];
      if (pointInRect(wx, wy, n.x - n.width / 2, n.y - n.height / 2, n.width, n.height)) {
        return n;
      }
    }
    return null;
  };

  BrainMap.prototype.getConnectionAt = function (wx, wy) {
    var threshold = 8 / this.camera.zoom;
    var ids = Object.keys(this.connections);
    for (var i = ids.length - 1; i >= 0; i--) {
      var c = this.connections[ids[i]];
      var fromNode = this.nodes[c.fromId];
      var toNode = this.nodes[c.toId];
      if (!fromNode || !toNode) continue;

      // Sample points along the bezier curve
      var x1 = fromNode.x, y1 = fromNode.y;
      var x2 = toNode.x, y2 = toNode.y;
      var cx1 = (x1 + x2) / 2;
      var cy1 = y1;
      var cx2 = (x1 + x2) / 2;
      var cy2 = y2;

      for (var t = 0; t <= 1; t += 0.05) {
        var px = bezierPoint(t, x1, cx1, cx2, x2);
        var py = bezierPoint(t, y1, cy1, cy2, y2);
        if (distance(wx, wy, px, py) < threshold) {
          return c;
        }
      }
    }
    return null;
  };

  // ---------------------------------------------------------------------------
  // Tool setting
  // ---------------------------------------------------------------------------

  BrainMap.prototype.setTool = function (toolName) {
    this.tool = toolName;
    this._connectSource = null;
    if (toolName === 'pan') {
      this.canvas.style.cursor = 'grab';
    } else if (toolName === 'connect') {
      this.canvas.style.cursor = 'crosshair';
    } else {
      this.canvas.style.cursor = 'default';
    }
    this._emit('tool:change', { tool: toolName });
  };

  // ---------------------------------------------------------------------------
  // Mouse event handlers
  // ---------------------------------------------------------------------------

  BrainMap.prototype._getCanvasPos = function (e) {
    var rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  BrainMap.prototype._onMouseDown = function (e) {
    if (e.button === 2) return; // right-click handled by contextmenu
    this._removeContextMenu();
    this.canvas.focus();

    var pos = this._getCanvasPos(e);
    var world = this.screenToWorld(pos.x, pos.y);
    var node = this.getNodeAt(world.x, world.y);

    // Connection tool
    if (this.tool === 'connect') {
      if (node) {
        if (!this._connectSource) {
          this._connectSource = node.id;
          this.selectedNodeIds.clear();
          this.selectedNodeIds.add(node.id);
        } else if (this._connectSource !== node.id) {
          this._emit('connection:request', { fromId: this._connectSource, toId: node.id });
          this._connectSource = null;
        }
      } else {
        this._connectSource = null;
      }
      return;
    }

    // Pan tool
    if (this.tool === 'pan' || (e.button === 1)) {
      this._panning = true;
      this._panStart = { x: pos.x, y: pos.y };
      this._panCameraStart = { x: this.camera.x, y: this.camera.y };
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    // Select tool
    if (node) {
      // Node dragging
      if (e.shiftKey) {
        if (this.selectedNodeIds.has(node.id)) {
          this.selectedNodeIds.delete(node.id);
        } else {
          this.selectedNodeIds.add(node.id);
        }
      } else {
        if (!this.selectedNodeIds.has(node.id)) {
          this.selectedNodeIds.clear();
          this.selectedConnectionIds.clear();
          this.selectedNodeIds.add(node.id);
        }
      }
      this._dragging = true;
      this._dragTarget = node.id;
      this._dragStart = { x: world.x, y: world.y };
      this._dragOffsets = {};
      var self = this;
      this.selectedNodeIds.forEach(function (nid) {
        var n = self.nodes[nid];
        if (n) {
          self._dragOffsets[nid] = { dx: n.x - world.x, dy: n.y - world.y };
        }
      });
      this.canvas.style.cursor = 'move';
    } else {
      // Check connection click
      var conn = this.getConnectionAt(world.x, world.y);
      if (conn) {
        if (!e.shiftKey) {
          this.selectedNodeIds.clear();
          this.selectedConnectionIds.clear();
        }
        if (this.selectedConnectionIds.has(conn.id)) {
          this.selectedConnectionIds.delete(conn.id);
        } else {
          this.selectedConnectionIds.add(conn.id);
        }
      } else {
        // Empty space click -> start panning
        if (!e.shiftKey) {
          this.selectedNodeIds.clear();
          this.selectedConnectionIds.clear();
        }
        this._panning = true;
        this._panStart = { x: pos.x, y: pos.y };
        this._panCameraStart = { x: this.camera.x, y: this.camera.y };
        this.canvas.style.cursor = 'grabbing';
      }
    }
  };

  BrainMap.prototype._onMouseMove = function (e) {
    var pos = this._getCanvasPos(e);
    var world = this.screenToWorld(pos.x, pos.y);

    if (this._panning) {
      var dx = (pos.x - this._panStart.x) / this.camera.zoom;
      var dy = (pos.y - this._panStart.y) / this.camera.zoom;
      this.camera.x = this._panCameraStart.x - dx;
      this.camera.y = this._panCameraStart.y - dy;
      return;
    }

    if (this._dragging && this._dragTarget) {
      var self = this;
      this.selectedNodeIds.forEach(function (nid) {
        var n = self.nodes[nid];
        var off = self._dragOffsets[nid];
        if (n && off) {
          n.x = world.x + off.dx;
          n.y = world.y + off.dy;
        }
      });
      return;
    }

    // Hover detection
    var hovNode = this.getNodeAt(world.x, world.y);
    this.hoveredNodeId = hovNode ? hovNode.id : null;
    if (!hovNode) {
      var hovConn = this.getConnectionAt(world.x, world.y);
      this.hoveredConnectionId = hovConn ? hovConn.id : null;
    } else {
      this.hoveredConnectionId = null;
    }

    // Cursor
    if (this.tool === 'select') {
      this.canvas.style.cursor = hovNode ? 'pointer' : 'default';
    }
  };

  BrainMap.prototype._onMouseUp = function (e) {
    if (this._dragging) {
      this._emit('node:dragend', { selectedIds: Array.from(this.selectedNodeIds) });
    }
    this._dragging = false;
    this._dragTarget = null;
    this._panning = false;
    if (this.tool === 'pan') {
      this.canvas.style.cursor = 'grab';
    } else if (this.tool === 'select') {
      this.canvas.style.cursor = 'default';
    }
  };

  BrainMap.prototype._onWheel = function (e) {
    e.preventDefault();
    var pos = this._getCanvasPos(e);
    var worldBefore = this.screenToWorld(pos.x, pos.y);

    var delta = -e.deltaY * 0.001;
    var newZoom = clamp(this.camera.zoom * (1 + delta), this.MIN_ZOOM, this.MAX_ZOOM);
    this.camera.zoom = newZoom;

    // Keep the point under the mouse stable
    var worldAfter = this.screenToWorld(pos.x, pos.y);
    this.camera.x += worldBefore.x - worldAfter.x;
    this.camera.y += worldBefore.y - worldAfter.y;
  };

  BrainMap.prototype._onDblClick = function (e) {
    var pos = this._getCanvasPos(e);
    var world = this.screenToWorld(pos.x, pos.y);
    var node = this.getNodeAt(world.x, world.y);

    if (node) {
      this._emit('node:dblclick', node);
    } else {
      this._emit('canvas:dblclick', { x: world.x, y: world.y });
    }
  };

  BrainMap.prototype._onContextMenu = function (e) {
    e.preventDefault();
    var pos = this._getCanvasPos(e);
    var world = this.screenToWorld(pos.x, pos.y);
    var node = this.getNodeAt(world.x, world.y);
    var conn = node ? null : this.getConnectionAt(world.x, world.y);

    if (node) {
      if (!this.selectedNodeIds.has(node.id)) {
        this.selectedNodeIds.clear();
        this.selectedConnectionIds.clear();
        this.selectedNodeIds.add(node.id);
      }
      this._showContextMenu(e.clientX, e.clientY, 'node', node);
    } else if (conn) {
      this.selectedNodeIds.clear();
      this.selectedConnectionIds.clear();
      this.selectedConnectionIds.add(conn.id);
      this._showContextMenu(e.clientX, e.clientY, 'connection', conn);
    } else {
      this._showContextMenu(e.clientX, e.clientY, 'canvas', { x: world.x, y: world.y });
    }
  };

  BrainMap.prototype._onKeyDown = function (e) {
    if (document.activeElement && document.activeElement !== this.canvas && document.activeElement !== document.body) return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
      var self = this;
      this.selectedNodeIds.forEach(function (id) { self._emit('node:delete', { id: id }); });
      this.selectedConnectionIds.forEach(function (id) { self._emit('connection:delete', { id: id }); });
      e.preventDefault();
    }

    if (e.key === 'Escape') {
      this.selectedNodeIds.clear();
      this.selectedConnectionIds.clear();
      this._connectSource = null;
      e.preventDefault();
    }

    if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
      var nodeIds = Object.keys(this.nodes);
      for (var i = 0; i < nodeIds.length; i++) {
        this.selectedNodeIds.add(nodeIds[i]);
      }
      e.preventDefault();
    }
  };

  // ---------------------------------------------------------------------------
  // Context menu (simple DOM overlay)
  // ---------------------------------------------------------------------------

  BrainMap.prototype._removeContextMenu = function () {
    if (this._contextMenu && this._contextMenu.parentNode) {
      this._contextMenu.parentNode.removeChild(this._contextMenu);
    }
    this._contextMenu = null;
  };

  BrainMap.prototype._showContextMenu = function (clientX, clientY, type, data) {
    this._removeContextMenu();

    var menu = document.createElement('div');
    menu.style.cssText = 'position:fixed;z-index:10000;background:#ffffff;border:1px solid #d4cde6;border-radius:8px;padding:4px 0;min-width:170px;box-shadow:0 8px 24px rgba(124,58,237,0.15);font-family:system-ui,sans-serif;font-size:13px;color:#1e1b4b;';

    var self = this;

    function addItem(label, callback) {
      var item = document.createElement('div');
      item.textContent = label;
      item.style.cssText = 'padding:8px 14px;cursor:pointer;transition:background 150ms;border-radius:4px;margin:0 4px;';
      item.addEventListener('mouseenter', function () { item.style.background = '#f1eef9'; });
      item.addEventListener('mouseleave', function () { item.style.background = 'transparent'; });
      item.addEventListener('click', function () {
        self._removeContextMenu();
        callback();
      });
      menu.appendChild(item);
    }

    function addSeparator() {
      var sep = document.createElement('div');
      sep.style.cssText = 'height:1px;background:#e8e4f3;margin:4px 8px;';
      menu.appendChild(sep);
    }

    if (type === 'node') {
      addItem('Edit Node', function () { self._emit('node:dblclick', data); });
      addItem('Delete Node', function () { self._emit('node:delete', { id: data.id }); });
      addSeparator();
      addItem('Connect From Here', function () {
        self.setTool('connect');
        self._connectSource = data.id;
      });
      addSeparator();
      addItem('Change Color...', function () { self._emit('node:colorpick', data); });
    } else if (type === 'connection') {
      addItem('Edit Connection', function () { self._emit('connection:dblclick', data); });
      addItem('Delete Connection', function () { self._emit('connection:delete', { id: data.id }); });
    } else {
      addItem('Add Node Here', function () { self._emit('canvas:dblclick', data); });
      addSeparator();
      addItem('Zoom to Fit', function () { self.zoomToFit(); });
      addItem('Auto Layout', function () { self.autoLayout(); });
      addSeparator();
      addItem('Toggle Grid', function () { self.showGrid = !self.showGrid; });
      addItem('Toggle Minimap', function () { self.showMinimap = !self.showMinimap; });
    }

    menu.style.left = clientX + 'px';
    menu.style.top = clientY + 'px';
    document.body.appendChild(menu);

    // Clamp to viewport
    var rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth) menu.style.left = (clientX - rect.width) + 'px';
    if (rect.bottom > window.innerHeight) menu.style.top = (clientY - rect.height) + 'px';

    this._contextMenu = menu;

    var removeOnClick = function (ev) {
      if (!menu.contains(ev.target)) {
        self._removeContextMenu();
        document.removeEventListener('mousedown', removeOnClick);
      }
    };
    setTimeout(function () {
      document.addEventListener('mousedown', removeOnClick);
    }, 0);
  };

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  BrainMap.prototype._startRenderLoop = function () {
    var self = this;
    function loop() {
      self.render();
      self._renderRAF = requestAnimationFrame(loop);
    }
    loop();
  };

  BrainMap.prototype.render = function () {
    var ctx = this.ctx;
    var w = this.canvasWidth;
    var h = this.canvasHeight;
    var dpr = this.dpr;
    var cam = this.camera;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Background — white
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // Grid
    if (this.showGrid) {
      this._renderGrid(ctx, w, h, cam);
    }

    // Apply camera transform
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // Connections
    this._renderConnections(ctx);

    // Connection in progress
    if (this._connectSource && this.tool === 'connect') {
      this._renderPendingConnection(ctx);
    }

    // Nodes
    this._renderNodes(ctx);

    ctx.restore();

    // Minimap
    if (this.showMinimap) {
      this._renderMinimap(ctx, w, h);
    }
  };

  BrainMap.prototype._renderGrid = function (ctx, w, h, cam) {
    var spacing = this.gridSpacing * cam.zoom;
    if (spacing < 8) return; // too dense, skip

    var offsetX = (w / 2 - cam.x * cam.zoom) % spacing;
    var offsetY = (h / 2 - cam.y * cam.zoom) % spacing;

    ctx.fillStyle = 'rgba(124, 58, 237, 0.12)';
    for (var x = offsetX; x < w; x += spacing) {
      for (var y = offsetY; y < h; y += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  BrainMap.prototype._renderConnections = function (ctx) {
    var ids = Object.keys(this.connections);
    for (var i = 0; i < ids.length; i++) {
      var c = this.connections[ids[i]];
      var fromNode = this.nodes[c.fromId];
      var toNode = this.nodes[c.toId];
      if (!fromNode || !toNode) continue;

      var x1 = fromNode.x, y1 = fromNode.y;
      var x2 = toNode.x, y2 = toNode.y;
      var cx1 = (x1 + x2) / 2, cy1 = y1;
      var cx2 = (x1 + x2) / 2, cy2 = y2;

      var selected = this.selectedConnectionIds.has(c.id);
      var hovered = this.hoveredConnectionId === c.id;

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x2, y2);

      ctx.strokeStyle = selected ? '#7c3aed' : (hovered ? '#a78bfa' : c.color);
      ctx.lineWidth = (selected || hovered ? c.width + 1 : c.width);

      if (c.style === 'dashed') {
        ctx.setLineDash([8, 4]);
      } else if (c.style === 'dotted') {
        ctx.setLineDash([2, 4]);
      } else {
        ctx.setLineDash([]);
      }

      ctx.stroke();
      ctx.setLineDash([]);

      // Animated dash
      if (c.animated) {
        ctx.strokeStyle = 'rgba(124,58,237,0.3)';
        ctx.lineWidth = c.width;
        var offset = (Date.now() / 30) % 20;
        ctx.setLineDash([6, 14]);
        ctx.lineDashOffset = -offset;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineDashOffset = 0;
      }

      // Arrow head
      var t = 0.95;
      var ax = bezierPoint(t, x1, cx1, cx2, x2);
      var ay = bezierPoint(t, y1, cy1, cy2, y2);
      var angle = Math.atan2(y2 - ay, x2 - ax);
      var arrowSize = 8;
      ctx.fillStyle = selected ? '#7c3aed' : c.color;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - arrowSize * Math.cos(angle - 0.3), y2 - arrowSize * Math.sin(angle - 0.3));
      ctx.lineTo(x2 - arrowSize * Math.cos(angle + 0.3), y2 - arrowSize * Math.sin(angle + 0.3));
      ctx.closePath();
      ctx.fill();

      // Label
      if (c.label) {
        var midX = bezierPoint(0.5, x1, cx1, cx2, x2);
        var midY = bezierPoint(0.5, y1, cy1, cy2, y2);
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = c.labelColor || '#9ca3af';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(c.label, midX, midY - 4);
      }
    }
  };

  BrainMap.prototype._renderPendingConnection = function (ctx) {
    var srcNode = this.nodes[this._connectSource];
    if (!srcNode) return;

    // We need the current mouse position in world coords
    // Use a temporary stored value from mousemove
    if (!this._lastMouseWorld) return;
    var mx = this._lastMouseWorld.x;
    var my = this._lastMouseWorld.y;

    ctx.beginPath();
    ctx.moveTo(srcNode.x, srcNode.y);
    ctx.lineTo(mx, my);
    ctx.strokeStyle = 'rgba(124, 58, 237, 0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  // Override mousemove to track world position for pending connection
  var origMouseMove = BrainMap.prototype._onMouseMove;
  BrainMap.prototype._onMouseMove = function (e) {
    var pos = this._getCanvasPos(e);
    this._lastMouseWorld = this.screenToWorld(pos.x, pos.y);
    origMouseMove.call(this, e);
  };

  BrainMap.prototype._renderNodes = function (ctx) {
    var ids = Object.keys(this.nodes);
    for (var i = 0; i < ids.length; i++) {
      var n = this.nodes[ids[i]];
      var selected = this.selectedNodeIds.has(n.id);
      var hovered = this.hoveredNodeId === n.id;

      var x = n.x - n.width / 2;
      var y = n.y - n.height / 2;
      var w = n.width;
      var h = n.height;
      var r = 10;

      // Shadow
      ctx.shadowColor = selected ? 'rgba(124, 58, 237, 0.4)' : 'rgba(124, 58, 237, 0.1)';
      ctx.shadowBlur = selected ? 16 : 8;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 2;

      // Shape
      ctx.beginPath();
      if (n.shape === 'circle') {
        var rad = Math.max(w, h) / 2;
        ctx.arc(n.x, n.y, rad, 0, Math.PI * 2);
      } else {
        // roundrect
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
      }
      ctx.closePath();

      ctx.fillStyle = n.color;
      ctx.fill();

      // Border
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.strokeStyle = selected ? '#7c3aed' : (hovered ? '#a78bfa' : n.borderColor);
      ctx.lineWidth = selected ? 3 : (hovered ? 2 : 1.5);
      ctx.stroke();

      // Title text
      ctx.font = (n.fontSize || 14) + 'px system-ui, sans-serif';
      ctx.fillStyle = n.textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      var maxTextWidth = w - 16;
      var title = n.title || '';
      if (ctx.measureText(title).width > maxTextWidth) {
        while (title.length > 0 && ctx.measureText(title + '...').width > maxTextWidth) {
          title = title.slice(0, -1);
        }
        title += '...';
      }
      ctx.fillText(title, n.x, n.y);

      // Links indicator
      if (n.links && n.links.length > 0) {
        ctx.font = '10px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText('\u{1F517}' + n.links.length, x + w - 4, y + h - 4);
      }

      // Tags
      if (n.tags && n.tags.length > 0) {
        ctx.font = '9px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(n.tags.slice(0, 3).map(function (t) { return '#' + t; }).join(' '), n.x, y + h + 4);
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Minimap
  // ---------------------------------------------------------------------------

  BrainMap.prototype._renderMinimap = function (ctx, canvasW, canvasH) {
    var mm = this.minimapSize;
    var pad = this.minimapPadding;
    var mx = canvasW - mm.width - pad;
    var my = canvasH - mm.height - pad;

    // Background
    ctx.fillStyle = 'rgba(248, 247, 252, 0.92)';
    ctx.strokeStyle = '#d4cde6';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(mx, my, mm.width, mm.height);
    ctx.fill();
    ctx.stroke();

    // Calculate bounds of all nodes
    var ids = Object.keys(this.nodes);
    if (ids.length === 0) return;

    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (var i = 0; i < ids.length; i++) {
      var n = this.nodes[ids[i]];
      minX = Math.min(minX, n.x - n.width / 2);
      minY = Math.min(minY, n.y - n.height / 2);
      maxX = Math.max(maxX, n.x + n.width / 2);
      maxY = Math.max(maxY, n.y + n.height / 2);
    }

    var worldW = maxX - minX || 1;
    var worldH = maxY - minY || 1;
    var margin = 40;
    minX -= margin; minY -= margin;
    worldW += margin * 2; worldH += margin * 2;

    var scaleX = (mm.width - 10) / worldW;
    var scaleY = (mm.height - 10) / worldH;
    var scale = Math.min(scaleX, scaleY);

    var offX = mx + (mm.width - worldW * scale) / 2;
    var offY = my + (mm.height - worldH * scale) / 2;

    // Draw connections
    ctx.strokeStyle = 'rgba(139, 92, 246, 0.3)';
    ctx.lineWidth = 0.5;
    var cids = Object.keys(this.connections);
    for (i = 0; i < cids.length; i++) {
      var c = this.connections[cids[i]];
      var fNode = this.nodes[c.fromId];
      var tNode = this.nodes[c.toId];
      if (!fNode || !tNode) continue;
      ctx.beginPath();
      ctx.moveTo(offX + (fNode.x - minX) * scale, offY + (fNode.y - minY) * scale);
      ctx.lineTo(offX + (tNode.x - minX) * scale, offY + (tNode.y - minY) * scale);
      ctx.stroke();
    }

    // Draw nodes
    for (i = 0; i < ids.length; i++) {
      var nd = this.nodes[ids[i]];
      var nx = offX + (nd.x - minX) * scale;
      var ny = offY + (nd.y - minY) * scale;
      ctx.fillStyle = this.selectedNodeIds.has(nd.id) ? '#7c3aed' : nd.color;
      ctx.beginPath();
      ctx.arc(nx, ny, Math.max(2, 3 * scale), 0, Math.PI * 2);
      ctx.fill();
    }

    // Viewport rectangle
    var vpTopLeft = this.screenToWorld(0, 0);
    var vpBottomRight = this.screenToWorld(canvasW, canvasH);
    var vx = offX + (vpTopLeft.x - minX) * scale;
    var vy = offY + (vpTopLeft.y - minY) * scale;
    var vw = (vpBottomRight.x - vpTopLeft.x) * scale;
    var vh = (vpBottomRight.y - vpTopLeft.y) * scale;

    ctx.strokeStyle = 'rgba(124, 58, 237, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(vx, vy, vw, vh);
  };

  // ---------------------------------------------------------------------------
  // Zoom to fit
  // ---------------------------------------------------------------------------

  BrainMap.prototype.zoomToFit = function () {
    var ids = Object.keys(this.nodes);
    if (ids.length === 0) {
      this.camera.x = 0;
      this.camera.y = 0;
      this.camera.zoom = 1;
      return;
    }

    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (var i = 0; i < ids.length; i++) {
      var n = this.nodes[ids[i]];
      minX = Math.min(minX, n.x - n.width / 2);
      minY = Math.min(minY, n.y - n.height / 2);
      maxX = Math.max(maxX, n.x + n.width / 2);
      maxY = Math.max(maxY, n.y + n.height / 2);
    }

    var padding = 60;
    var worldW = maxX - minX + padding * 2;
    var worldH = maxY - minY + padding * 2;

    var zoomX = this.canvasWidth / worldW;
    var zoomY = this.canvasHeight / worldH;
    this.camera.zoom = clamp(Math.min(zoomX, zoomY), this.MIN_ZOOM, this.MAX_ZOOM);
    this.camera.x = (minX + maxX) / 2;
    this.camera.y = (minY + maxY) / 2;
  };

  // ---------------------------------------------------------------------------
  // Pan to a specific node (used by Search)
  // ---------------------------------------------------------------------------

  BrainMap.prototype.panToNode = function (nodeId) {
    var node = this.nodes[nodeId];
    if (!node) return;
    // Center camera on the node and ensure a readable zoom level
    this.camera.x = node.x;
    this.camera.y = node.y;
    this.camera.zoom = Math.max(1, this.camera.zoom);
    // Highlight it
    this.selectedNodeIds.clear();
    this.selectedNodeIds.add(nodeId);
    this._emit('node:selected', { id: nodeId });
  };

  BrainMap.prototype.highlightNodes = function (nodeIds) {
    this._highlightedIds = nodeIds || [];
  };

  BrainMap.prototype.clearHighlights = function () {
    this._highlightedIds = [];
  };

  // ---------------------------------------------------------------------------
  // Force-directed auto layout
  // ---------------------------------------------------------------------------

  BrainMap.prototype.autoLayout = function (iterations) {
    iterations = iterations || 100;

    var ids = Object.keys(this.nodes);
    if (ids.length < 2) return;

    var nodes = {};
    for (var i = 0; i < ids.length; i++) {
      var n = this.nodes[ids[i]];
      nodes[n.id] = { x: n.x, y: n.y, vx: 0, vy: 0 };
    }

    var conns = Object.keys(this.connections).map(function (cid) {
      return this.connections[cid];
    }.bind(this));

    var repulsion = 8000;
    var attraction = 0.005;
    var damping = 0.9;
    var idealLength = 200;

    for (var iter = 0; iter < iterations; iter++) {
      // Repulsion between all pairs
      for (var a = 0; a < ids.length; a++) {
        for (var b = a + 1; b < ids.length; b++) {
          var na = nodes[ids[a]];
          var nb = nodes[ids[b]];
          var dx = nb.x - na.x;
          var dy = nb.y - na.y;
          var dist = Math.sqrt(dx * dx + dy * dy) || 1;
          var force = repulsion / (dist * dist);
          var fx = (dx / dist) * force;
          var fy = (dy / dist) * force;
          na.vx -= fx;
          na.vy -= fy;
          nb.vx += fx;
          nb.vy += fy;
        }
      }

      // Attraction along connections
      for (var c = 0; c < conns.length; c++) {
        var conn = conns[c];
        var nf = nodes[conn.fromId];
        var nt = nodes[conn.toId];
        if (!nf || !nt) continue;
        var dx2 = nt.x - nf.x;
        var dy2 = nt.y - nf.y;
        var dist2 = Math.sqrt(dx2 * dx2 + dy2 * dy2) || 1;
        var diff = dist2 - idealLength;
        var fx2 = (dx2 / dist2) * diff * attraction;
        var fy2 = (dy2 / dist2) * diff * attraction;
        nf.vx += fx2;
        nf.vy += fy2;
        nt.vx -= fx2;
        nt.vy -= fy2;
      }

      // Apply velocity
      for (var d = 0; d < ids.length; d++) {
        var nd = nodes[ids[d]];
        nd.vx *= damping;
        nd.vy *= damping;
        nd.x += nd.vx;
        nd.y += nd.vy;
      }
    }

    // Set target positions for smooth animation
    this._animationTargets = {};
    for (var e = 0; e < ids.length; e++) {
      var id = ids[e];
      this._animationTargets[id] = { x: nodes[id].x, y: nodes[id].y };
    }
    this._animating = true;
    this._animationProgress = 0;
    this._animateLayout();
  };

  BrainMap.prototype._animateLayout = function () {
    var self = this;
    var duration = 500;
    var start = performance.now();

    var origins = {};
    var ids = Object.keys(this._animationTargets);
    for (var i = 0; i < ids.length; i++) {
      var n = this.nodes[ids[i]];
      if (n) origins[ids[i]] = { x: n.x, y: n.y };
    }

    function step(now) {
      var t = Math.min((now - start) / duration, 1);
      // Ease out quad
      var ease = t * (2 - t);

      for (var j = 0; j < ids.length; j++) {
        var id = ids[j];
        var node = self.nodes[id];
        var orig = origins[id];
        var target = self._animationTargets[id];
        if (node && orig && target) {
          node.x = lerp(orig.x, target.x, ease);
          node.y = lerp(orig.y, target.y, ease);
        }
      }

      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        self._animating = false;
        self._animationTargets = {};
      }
    }
    requestAnimationFrame(step);
  };

  // ---------------------------------------------------------------------------
  // Export as image
  // ---------------------------------------------------------------------------

  BrainMap.prototype.exportAsImage = function () {
    // Temporarily render at 2x for quality
    var origCamera = { x: this.camera.x, y: this.camera.y, zoom: this.camera.zoom };

    this.zoomToFit();
    this.render();

    var dataUrl = this.canvas.toDataURL('image/png');

    // Restore camera
    this.camera.x = origCamera.x;
    this.camera.y = origCamera.y;
    this.camera.zoom = origCamera.zoom;

    return dataUrl;
  };

  // ---------------------------------------------------------------------------
  // Destroy
  // ---------------------------------------------------------------------------

  BrainMap.prototype.destroy = function () {
    this.canvas.removeEventListener('mousedown', this._boundHandlers.mousedown);
    this.canvas.removeEventListener('mousemove', this._boundHandlers.mousemove);
    this.canvas.removeEventListener('mouseup', this._boundHandlers.mouseup);
    this.canvas.removeEventListener('wheel', this._boundHandlers.wheel);
    this.canvas.removeEventListener('dblclick', this._boundHandlers.dblclick);
    this.canvas.removeEventListener('contextmenu', this._boundHandlers.contextmenu);
    document.removeEventListener('keydown', this._boundHandlers.keydown);
    window.removeEventListener('resize', this._boundHandlers.resize);
    if (this._renderRAF) cancelAnimationFrame(this._renderRAF);
    this._removeContextMenu();
  };

  // ---------------------------------------------------------------------------
  // Expose
  // ---------------------------------------------------------------------------

  window.ObsidianSteroids.BrainMap = BrainMap;

})();
