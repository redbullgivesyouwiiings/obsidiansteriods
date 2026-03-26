/**
 * ConnectionManager - Manages CRUD operations for mind map connections.
 * Works with the BrainMap canvas engine, NodeManager, and optional Storage module.
 */
(function () {
  'use strict';

  window.ObsidianSteroids = window.ObsidianSteroids || {};

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  function generateId() {
    return 'conn_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
  }

  var CONNECTION_DEFAULTS = {
    fromId: null,
    toId: null,
    color: '#6b7280',
    width: 2,
    style: 'solid',
    label: '',
    labelColor: '#374151',
    animated: false
  };

  var VALID_STYLES = ['solid', 'dashed', 'dotted'];

  // ---------------------------------------------------------------------------
  // ConnectionManager Class
  // ---------------------------------------------------------------------------

  /**
   * @param {object} [options]
   * @param {object} [options.storage]      - Storage module reference
   * @param {object} [options.nodeManager]  - NodeManager reference (for endpoint validation)
   */
  function ConnectionManager(options) {
    options = options || {};
    this.storage = options.storage || null;
    this.nodeManager = options.nodeManager || null;

    this._connections = {}; // id -> connection
    this._listeners = {};
  }

  // ---------------------------------------------------------------------------
  // Event emitter
  // ---------------------------------------------------------------------------

  ConnectionManager.prototype.on = function (event, fn) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(fn);
  };

  ConnectionManager.prototype.off = function (event, fn) {
    var arr = this._listeners[event];
    if (!arr) return;
    this._listeners[event] = arr.filter(function (f) { return f !== fn; });
  };

  ConnectionManager.prototype._emit = function (event, data) {
    var arr = this._listeners[event];
    if (!arr) return;
    for (var i = 0; i < arr.length; i++) {
      arr[i](data);
    }
  };

  // ---------------------------------------------------------------------------
  // Validation
  // ---------------------------------------------------------------------------

  ConnectionManager.prototype._validate = function (props, isCreate) {
    var errors = [];

    if (isCreate) {
      if (!props.fromId || typeof props.fromId !== 'string') {
        errors.push('fromId is required and must be a string');
      }
      if (!props.toId || typeof props.toId !== 'string') {
        errors.push('toId is required and must be a string');
      }
      if (props.fromId && props.toId && props.fromId === props.toId) {
        errors.push('fromId and toId must be different (no self-connections)');
      }

      // Validate endpoints exist
      if (this.nodeManager) {
        if (props.fromId && !this.nodeManager.get(props.fromId)) {
          errors.push('fromId "' + props.fromId + '" does not reference an existing node');
        }
        if (props.toId && !this.nodeManager.get(props.toId)) {
          errors.push('toId "' + props.toId + '" does not reference an existing node');
        }
      }
    }

    if (props.style !== undefined && VALID_STYLES.indexOf(props.style) === -1) {
      errors.push('style must be one of: ' + VALID_STYLES.join(', '));
    }

    if (props.width !== undefined) {
      if (typeof props.width !== 'number' || props.width < 0.5 || props.width > 20) {
        errors.push('width must be a number between 0.5 and 20');
      }
    }

    if (props.color !== undefined && typeof props.color !== 'string') {
      errors.push('color must be a string');
    }

    if (props.label !== undefined && typeof props.label !== 'string') {
      errors.push('label must be a string');
    }

    if (props.labelColor !== undefined && typeof props.labelColor !== 'string') {
      errors.push('labelColor must be a string');
    }

    if (props.animated !== undefined && typeof props.animated !== 'boolean') {
      errors.push('animated must be a boolean');
    }

    return errors;
  };

  /**
   * Check if a duplicate connection already exists between two nodes.
   * @param {string} fromId
   * @param {string} toId
   * @returns {boolean}
   */
  ConnectionManager.prototype._isDuplicate = function (fromId, toId) {
    var ids = Object.keys(this._connections);
    for (var i = 0; i < ids.length; i++) {
      var c = this._connections[ids[i]];
      if (c.fromId === fromId && c.toId === toId) return true;
    }
    return false;
  };

  // ---------------------------------------------------------------------------
  // CRUD
  // ---------------------------------------------------------------------------

  /**
   * Create a new connection.
   * @param {object} props - Must include fromId and toId
   * @returns {object} The created connection
   */
  ConnectionManager.prototype.create = function (props) {
    props = props || {};

    var errors = this._validate(props, true);
    if (errors.length > 0) {
      throw new Error('ConnectionManager.create validation failed: ' + errors.join('; '));
    }

    if (this._isDuplicate(props.fromId, props.toId)) {
      throw new Error('A connection from "' + props.fromId + '" to "' + props.toId + '" already exists');
    }

    var conn = {};
    var k;
    for (k in CONNECTION_DEFAULTS) {
      conn[k] = CONNECTION_DEFAULTS[k];
    }
    for (k in props) {
      conn[k] = props[k];
    }

    if (!conn.id) {
      conn.id = generateId();
    }

    this._connections[conn.id] = conn;
    this._emit('connection:created', conn);
    this._persist();

    return conn;
  };

  /**
   * Get a connection by id.
   * @param {string} id
   * @returns {object|null}
   */
  ConnectionManager.prototype.get = function (id) {
    return this._connections[id] || null;
  };

  /**
   * Get all connections as an array.
   * @returns {object[]}
   */
  ConnectionManager.prototype.getAll = function () {
    var result = [];
    var ids = Object.keys(this._connections);
    for (var i = 0; i < ids.length; i++) {
      result.push(this._connections[ids[i]]);
    }
    return result;
  };

  /**
   * Get all connections involving a given node (as source or target).
   * @param {string} nodeId
   * @returns {object[]}
   */
  ConnectionManager.prototype.getForNode = function (nodeId) {
    var result = [];
    var ids = Object.keys(this._connections);
    for (var i = 0; i < ids.length; i++) {
      var c = this._connections[ids[i]];
      if (c.fromId === nodeId || c.toId === nodeId) {
        result.push(c);
      }
    }
    return result;
  };

  /**
   * Update a connection's properties.
   * @param {string} id
   * @param {object} props
   * @returns {object|null} Updated connection or null if not found
   */
  ConnectionManager.prototype.update = function (id, props) {
    var conn = this._connections[id];
    if (!conn) return null;

    var errors = this._validate(props, false);
    if (errors.length > 0) {
      throw new Error('ConnectionManager.update validation failed: ' + errors.join('; '));
    }

    for (var k in props) {
      if (k === 'id') continue; // never change id
      // Changing endpoints
      if (k === 'fromId' || k === 'toId') {
        var newFromId = k === 'fromId' ? props[k] : conn.fromId;
        var newToId = k === 'toId' ? props[k] : conn.toId;
        if (newFromId === newToId) {
          throw new Error('Cannot update: fromId and toId must be different');
        }
        if (this.nodeManager) {
          if (k === 'fromId' && !this.nodeManager.get(props[k])) {
            throw new Error('fromId "' + props[k] + '" does not reference an existing node');
          }
          if (k === 'toId' && !this.nodeManager.get(props[k])) {
            throw new Error('toId "' + props[k] + '" does not reference an existing node');
          }
        }
      }
      conn[k] = props[k];
    }

    this._emit('connection:updated', conn);
    this._persist();

    return conn;
  };

  /**
   * Remove a connection by id.
   * @param {string} id
   * @returns {boolean} true if removed
   */
  ConnectionManager.prototype.remove = function (id) {
    var conn = this._connections[id];
    if (!conn) return false;

    delete this._connections[id];
    this._emit('connection:removed', { id: id, connection: conn });
    this._persist();

    return true;
  };

  /**
   * Remove all connections involving a given node.
   * @param {string} nodeId
   * @returns {number} Number of connections removed
   */
  ConnectionManager.prototype.removeForNode = function (nodeId) {
    var toRemove = [];
    var ids = Object.keys(this._connections);
    for (var i = 0; i < ids.length; i++) {
      var c = this._connections[ids[i]];
      if (c.fromId === nodeId || c.toId === nodeId) {
        toRemove.push(ids[i]);
      }
    }

    for (var j = 0; j < toRemove.length; j++) {
      var removed = this._connections[toRemove[j]];
      delete this._connections[toRemove[j]];
      this._emit('connection:removed', { id: toRemove[j], connection: removed });
    }

    if (toRemove.length > 0) {
      this._persist();
    }

    return toRemove.length;
  };

  // ---------------------------------------------------------------------------
  // Import / Export
  // ---------------------------------------------------------------------------

  /**
   * Bulk import connections. Replaces all existing connections.
   * @param {object[]} conns
   */
  ConnectionManager.prototype.importConnections = function (conns) {
    if (!Array.isArray(conns)) throw new Error('importConnections expects an array');

    this._connections = {};
    for (var i = 0; i < conns.length; i++) {
      var c = conns[i];
      if (!c.id) c.id = generateId();
      // Apply defaults for missing fields
      for (var k in CONNECTION_DEFAULTS) {
        if (c[k] === undefined) c[k] = CONNECTION_DEFAULTS[k];
      }
      this._connections[c.id] = c;
    }
    this._emit('connections:imported', this.getAll());
    this._persist();
  };

  /**
   * Export all connections as a plain array (deep copy).
   * @returns {object[]}
   */
  ConnectionManager.prototype.exportConnections = function () {
    return JSON.parse(JSON.stringify(this.getAll()));
  };

  // ---------------------------------------------------------------------------
  // Persistence helper
  // ---------------------------------------------------------------------------

  ConnectionManager.prototype._persist = function () {
    if (this.storage && typeof this.storage.save === 'function') {
      this.storage.save('connections', this.exportConnections());
    }
  };

  /**
   * Load connections from storage.
   */
  ConnectionManager.prototype.loadFromStorage = function () {
    if (!this.storage || typeof this.storage.load !== 'function') return;
    var data = this.storage.load('connections');
    if (Array.isArray(data)) {
      this.importConnections(data);
    }
  };

  // ---------------------------------------------------------------------------
  // Expose
  // ---------------------------------------------------------------------------

  window.ObsidianSteroids.ConnectionManager = ConnectionManager;

})();
