/**
 * NodeManager - Manages CRUD operations for mind map nodes.
 * Works with the BrainMap canvas engine and optional Storage module.
 */
(function () {
  'use strict';

  window.ObsidianSteroids = window.ObsidianSteroids || {};

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  function generateId() {
    return 'node_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
  }

  var NODE_DEFAULTS = {
    x: 0,
    y: 0,
    width: 160,
    height: 60,
    title: 'New Node',
    content: '',
    color: '#3b82f6',
    borderColor: '#2563eb',
    textColor: '#ffffff',
    fontSize: 14,
    shape: 'roundrect',
    image: null,
    links: [],
    tags: []
  };

  var VALID_SHAPES = ['roundrect', 'circle', 'rect'];

  // ---------------------------------------------------------------------------
  // NodeManager Class
  // ---------------------------------------------------------------------------

  /**
   * @param {object} [options]
   * @param {object} [options.storage]           - Storage module reference (must have save/load)
   * @param {object} [options.connectionManager] - ConnectionManager reference (for cascading deletes)
   */
  function NodeManager(options) {
    options = options || {};
    this.storage = options.storage || null;
    this.connectionManager = options.connectionManager || null;

    this._nodes = {}; // id -> node
    this._listeners = {};
  }

  // ---------------------------------------------------------------------------
  // Event emitter
  // ---------------------------------------------------------------------------

  NodeManager.prototype.on = function (event, fn) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(fn);
  };

  NodeManager.prototype.off = function (event, fn) {
    var arr = this._listeners[event];
    if (!arr) return;
    this._listeners[event] = arr.filter(function (f) { return f !== fn; });
  };

  NodeManager.prototype._emit = function (event, data) {
    var arr = this._listeners[event];
    if (!arr) return;
    for (var i = 0; i < arr.length; i++) {
      arr[i](data);
    }
  };

  // ---------------------------------------------------------------------------
  // Validation
  // ---------------------------------------------------------------------------

  NodeManager.prototype._validate = function (props) {
    var errors = [];

    if (props.title !== undefined) {
      if (typeof props.title !== 'string') errors.push('title must be a string');
      if (typeof props.title === 'string' && props.title.length > 500) errors.push('title exceeds 500 characters');
    }

    if (props.content !== undefined && typeof props.content !== 'string') {
      errors.push('content must be a string');
    }

    if (props.x !== undefined && typeof props.x !== 'number') errors.push('x must be a number');
    if (props.y !== undefined && typeof props.y !== 'number') errors.push('y must be a number');

    if (props.width !== undefined) {
      if (typeof props.width !== 'number' || props.width < 20) errors.push('width must be a number >= 20');
    }
    if (props.height !== undefined) {
      if (typeof props.height !== 'number' || props.height < 20) errors.push('height must be a number >= 20');
    }

    if (props.fontSize !== undefined) {
      if (typeof props.fontSize !== 'number' || props.fontSize < 6 || props.fontSize > 72) {
        errors.push('fontSize must be a number between 6 and 72');
      }
    }

    if (props.shape !== undefined && VALID_SHAPES.indexOf(props.shape) === -1) {
      errors.push('shape must be one of: ' + VALID_SHAPES.join(', '));
    }

    if (props.color !== undefined && typeof props.color !== 'string') errors.push('color must be a string');
    if (props.borderColor !== undefined && typeof props.borderColor !== 'string') errors.push('borderColor must be a string');
    if (props.textColor !== undefined && typeof props.textColor !== 'string') errors.push('textColor must be a string');

    if (props.links !== undefined) {
      if (!Array.isArray(props.links)) {
        errors.push('links must be an array');
      } else {
        for (var i = 0; i < props.links.length; i++) {
          var link = props.links[i];
          if (!link || typeof link !== 'object') {
            errors.push('links[' + i + '] must be an object');
          }
        }
      }
    }

    if (props.tags !== undefined) {
      if (!Array.isArray(props.tags)) {
        errors.push('tags must be an array');
      } else {
        for (var j = 0; j < props.tags.length; j++) {
          if (typeof props.tags[j] !== 'string') {
            errors.push('tags[' + j + '] must be a string');
          }
        }
      }
    }

    return errors;
  };

  // ---------------------------------------------------------------------------
  // CRUD
  // ---------------------------------------------------------------------------

  /**
   * Create a new node with defaults merged in.
   * @param {object} [props] - Partial node properties
   * @returns {object} The created node
   */
  NodeManager.prototype.create = function (props) {
    props = props || {};

    var errors = this._validate(props);
    if (errors.length > 0) {
      throw new Error('NodeManager.create validation failed: ' + errors.join('; '));
    }

    var node = {};
    var k;
    for (k in NODE_DEFAULTS) {
      node[k] = NODE_DEFAULTS[k];
    }
    for (k in props) {
      node[k] = props[k];
    }

    if (!node.id) {
      node.id = generateId();
    }

    // Deep-copy arrays
    node.links = node.links ? JSON.parse(JSON.stringify(node.links)) : [];
    node.tags = node.tags ? node.tags.slice() : [];

    this._nodes[node.id] = node;
    this._emit('node:created', node);
    this._persist();

    return node;
  };

  /**
   * Get a node by id.
   * @param {string} id
   * @returns {object|null}
   */
  NodeManager.prototype.get = function (id) {
    return this._nodes[id] || null;
  };

  /**
   * Get all nodes as an array.
   * @returns {object[]}
   */
  NodeManager.prototype.getAll = function () {
    var result = [];
    var ids = Object.keys(this._nodes);
    for (var i = 0; i < ids.length; i++) {
      result.push(this._nodes[ids[i]]);
    }
    return result;
  };

  /**
   * Update a node's properties.
   * @param {string} id
   * @param {object} props
   * @returns {object|null} Updated node or null if not found
   */
  NodeManager.prototype.update = function (id, props) {
    var node = this._nodes[id];
    if (!node) return null;

    var errors = this._validate(props);
    if (errors.length > 0) {
      throw new Error('NodeManager.update validation failed: ' + errors.join('; '));
    }

    for (var k in props) {
      if (k === 'id') continue; // never allow changing id
      if (k === 'links') {
        node.links = JSON.parse(JSON.stringify(props.links));
      } else if (k === 'tags') {
        node.tags = props.tags.slice();
      } else {
        node[k] = props[k];
      }
    }

    this._emit('node:updated', node);
    this._persist();

    return node;
  };

  /**
   * Remove a node and its associated connections.
   * @param {string} id
   * @returns {boolean} true if removed
   */
  NodeManager.prototype.remove = function (id) {
    var node = this._nodes[id];
    if (!node) return false;

    // Cascade: remove connections involving this node
    if (this.connectionManager && typeof this.connectionManager.removeForNode === 'function') {
      this.connectionManager.removeForNode(id);
    }

    delete this._nodes[id];
    this._emit('node:removed', { id: id, node: node });
    this._persist();

    return true;
  };

  // ---------------------------------------------------------------------------
  // Search
  // ---------------------------------------------------------------------------

  /**
   * Search nodes by title, content, or tags.
   * @param {string} query - case-insensitive search string
   * @returns {object[]} Matching nodes
   */
  NodeManager.prototype.search = function (query) {
    if (!query || typeof query !== 'string') return [];
    var q = query.toLowerCase();
    var results = [];
    var ids = Object.keys(this._nodes);

    for (var i = 0; i < ids.length; i++) {
      var n = this._nodes[ids[i]];
      var match = false;

      if (n.title && n.title.toLowerCase().indexOf(q) !== -1) match = true;
      if (!match && n.content && n.content.toLowerCase().indexOf(q) !== -1) match = true;
      if (!match && n.tags) {
        for (var t = 0; t < n.tags.length; t++) {
          if (n.tags[t].toLowerCase().indexOf(q) !== -1) { match = true; break; }
        }
      }

      if (match) results.push(n);
    }

    return results;
  };

  // ---------------------------------------------------------------------------
  // Graph helpers
  // ---------------------------------------------------------------------------

  /**
   * Get all nodes directly connected to a given node.
   * @param {string} id
   * @returns {object[]}
   */
  NodeManager.prototype.getConnectedNodes = function (id) {
    if (!this.connectionManager) return [];

    var conns = this.connectionManager.getForNode(id);
    var nodeIds = {};
    for (var i = 0; i < conns.length; i++) {
      var c = conns[i];
      if (c.fromId === id && c.toId !== id) nodeIds[c.toId] = true;
      if (c.toId === id && c.fromId !== id) nodeIds[c.fromId] = true;
    }

    var result = [];
    var keys = Object.keys(nodeIds);
    for (var j = 0; j < keys.length; j++) {
      var n = this._nodes[keys[j]];
      if (n) result.push(n);
    }
    return result;
  };

  // ---------------------------------------------------------------------------
  // Import / Export
  // ---------------------------------------------------------------------------

  /**
   * Bulk import nodes. Replaces all existing nodes.
   * @param {object[]} nodes
   */
  NodeManager.prototype.importNodes = function (nodes) {
    if (!Array.isArray(nodes)) throw new Error('importNodes expects an array');

    this._nodes = {};
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (!n.id) n.id = generateId();
      // Apply defaults for missing fields
      for (var k in NODE_DEFAULTS) {
        if (n[k] === undefined) n[k] = NODE_DEFAULTS[k];
      }
      this._nodes[n.id] = n;
    }
    this._emit('nodes:imported', this.getAll());
    this._persist();
  };

  /**
   * Export all nodes as a plain array (deep copy).
   * @returns {object[]}
   */
  NodeManager.prototype.exportNodes = function () {
    return JSON.parse(JSON.stringify(this.getAll()));
  };

  // ---------------------------------------------------------------------------
  // Persistence helper
  // ---------------------------------------------------------------------------

  NodeManager.prototype._persist = function () {
    if (this.storage && typeof this.storage.save === 'function') {
      this.storage.save('nodes', this.exportNodes());
    }
  };

  /**
   * Load nodes from storage.
   */
  NodeManager.prototype.loadFromStorage = function () {
    if (!this.storage || typeof this.storage.load !== 'function') return;
    var data = this.storage.load('nodes');
    if (Array.isArray(data)) {
      this.importNodes(data);
    }
  };

  // ---------------------------------------------------------------------------
  // Expose
  // ---------------------------------------------------------------------------

  window.ObsidianSteroids.NodeManager = NodeManager;

})();
