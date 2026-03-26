/**
 * ObsidianSteroids - Search Module
 * Search nodes by title, content, tags with debounced input, dropdown results,
 * and keyboard navigation.
 */
(function () {
  'use strict';

  window.ObsidianSteroids = window.ObsidianSteroids || {};

  var DEBOUNCE_MS = 300;

  class Search {
    constructor() {
      this.inputElement = null;
      this.brainMap = null;
      this.nodeManager = null;

      this.dropdown = null;
      this.results = [];
      this.selectedIndex = -1;
      this.highlightedNodeIds = [];

      this._debounceTimer = null;
      this._boundOnInput = null;
      this._boundOnKeyDown = null;
      this._boundOnBlur = null;
      this._boundOnDocClick = null;
    }

    /**
     * Initialize the search module.
     * @param {HTMLInputElement} inputElement - The search input field.
     * @param {object} brainMap - The brain map instance (provides panToNode, zoomToNode, etc.).
     * @param {object} nodeManager - The node manager (provides getNodes, getNodeById, etc.).
     */
    init(inputElement, brainMap, nodeManager) {
      this.inputElement = inputElement;
      this.brainMap = brainMap;
      this.nodeManager = nodeManager;

      this._createDropdown();
      this._bindEvents();
    }

    /**
     * Search nodes by query string.
     * Supports plain text, tag:tagname, and connected:nodename syntax.
     * Returns an array of matching node objects.
     */
    search(query) {
      if (!query || !query.trim()) {
        this.results = [];
        return this.results;
      }

      query = query.trim();
      var nodes = this._getAllNodes();

      // Check for special search syntax
      var tagMatch = query.match(/^tag:(.+)$/i);
      var connectedMatch = query.match(/^connected:(.+)$/i);

      if (tagMatch) {
        this.results = this._searchByTag(nodes, tagMatch[1].trim());
      } else if (connectedMatch) {
        this.results = this._searchByConnection(nodes, connectedMatch[1].trim());
      } else {
        this.results = this._searchByText(nodes, query.toLowerCase());
      }

      return this.results;
    }

    /**
     * Highlight matching nodes on the canvas.
     */
    highlightResults(nodes) {
      this.clearHighlight();

      if (!nodes || nodes.length === 0) return;

      this.highlightedNodeIds = [];

      for (var i = 0; i < nodes.length; i++) {
        var node = nodes[i];
        var nodeId = node.id || node.nodeId;
        if (!nodeId) continue;

        this.highlightedNodeIds.push(nodeId);

        // Try to highlight via brainMap or nodeManager API
        var el = document.querySelector('[data-node-id="' + nodeId + '"]');
        if (el) {
          el.classList.add('os-search-highlight');
        }
      }

      // Notify brain map of highlights if it supports it
      if (this.brainMap && typeof this.brainMap.highlightNodes === 'function') {
        this.brainMap.highlightNodes(this.highlightedNodeIds);
      }
    }

    /**
     * Clear all search highlights from the canvas.
     */
    clearHighlight() {
      // Remove CSS class highlights
      var highlighted = document.querySelectorAll('.os-search-highlight');
      for (var i = 0; i < highlighted.length; i++) {
        highlighted[i].classList.remove('os-search-highlight');
      }

      // Notify brain map to clear highlights
      if (this.brainMap && typeof this.brainMap.clearHighlights === 'function') {
        this.brainMap.clearHighlights();
      }

      this.highlightedNodeIds = [];
    }

    /**
     * Destroy the search module and clean up events.
     */
    destroy() {
      if (this.inputElement) {
        this.inputElement.removeEventListener('input', this._boundOnInput);
        this.inputElement.removeEventListener('keydown', this._boundOnKeyDown);
        this.inputElement.removeEventListener('blur', this._boundOnBlur);
      }
      if (this._boundOnDocClick) {
        document.removeEventListener('click', this._boundOnDocClick);
      }
      if (this.dropdown && this.dropdown.parentNode) {
        this.dropdown.parentNode.removeChild(this.dropdown);
      }
      this.clearHighlight();
      if (this._debounceTimer) clearTimeout(this._debounceTimer);
    }

    // ---- Private: Search Strategies ----

    /**
     * Plain text search across title, content, and tags.
     */
    _searchByText(nodes, queryLower) {
      var results = [];
      for (var i = 0; i < nodes.length; i++) {
        var node = nodes[i];
        var title = (node.title || '').toLowerCase();
        var content = (node.content || '').toLowerCase();
        var tags = (node.tags || []).join(' ').toLowerCase();

        if (
          title.indexOf(queryLower) !== -1 ||
          content.indexOf(queryLower) !== -1 ||
          tags.indexOf(queryLower) !== -1
        ) {
          // Calculate relevance score: title match is most relevant
          var score = 0;
          if (title.indexOf(queryLower) !== -1) score += 10;
          if (title === queryLower) score += 20;
          if (content.indexOf(queryLower) !== -1) score += 5;
          if (tags.indexOf(queryLower) !== -1) score += 3;

          results.push({ node: node, score: score });
        }
      }

      // Sort by relevance (highest first)
      results.sort(function (a, b) { return b.score - a.score; });

      return results.map(function (r) { return r.node; });
    }

    /**
     * Search nodes that have a specific tag.
     */
    _searchByTag(nodes, tagQuery) {
      var tagLower = tagQuery.toLowerCase();
      var results = [];

      for (var i = 0; i < nodes.length; i++) {
        var node = nodes[i];
        var tags = node.tags || [];
        for (var t = 0; t < tags.length; t++) {
          if (tags[t].toLowerCase().indexOf(tagLower) !== -1) {
            results.push(node);
            break;
          }
        }
      }

      return results;
    }

    /**
     * Search nodes connected to a node matching the given name.
     */
    _searchByConnection(nodes, nodeName) {
      var nameLower = nodeName.toLowerCase();
      var results = [];

      // Find the source node(s) matching the name
      var sourceNodes = [];
      for (var i = 0; i < nodes.length; i++) {
        if ((nodes[i].title || '').toLowerCase().indexOf(nameLower) !== -1) {
          sourceNodes.push(nodes[i]);
        }
      }

      if (sourceNodes.length === 0) return results;

      // Collect IDs of source nodes
      var sourceIds = {};
      for (var s = 0; s < sourceNodes.length; s++) {
        sourceIds[sourceNodes[s].id || sourceNodes[s].nodeId] = true;
      }

      // Get connections from brainMap or nodeManager
      var connections = this._getAllConnections();

      // Find all nodes connected to any source node
      var connectedIds = {};
      for (var c = 0; c < connections.length; c++) {
        var conn = connections[c];
        var fromId = conn.from || conn.sourceId || conn.fromNodeId;
        var toId = conn.to || conn.targetId || conn.toNodeId;

        if (sourceIds[fromId]) connectedIds[toId] = true;
        if (sourceIds[toId]) connectedIds[fromId] = true;
      }

      // Collect connected nodes
      for (var j = 0; j < nodes.length; j++) {
        var nid = nodes[j].id || nodes[j].nodeId;
        if (connectedIds[nid] && !sourceIds[nid]) {
          results.push(nodes[j]);
        }
      }

      return results;
    }

    // ---- Private: Data Access Helpers ----

    /**
     * Get all nodes from the node manager.
     */
    _getAllNodes() {
      if (this.nodeManager) {
        if (typeof this.nodeManager.getAll === 'function') {
          return this.nodeManager.getAll();
        }
        if (typeof this.nodeManager.getNodes === 'function') {
          return this.nodeManager.getNodes();
        }
        if (typeof this.nodeManager.getAllNodes === 'function') {
          return this.nodeManager.getAllNodes();
        }
        if (this.nodeManager.nodes) {
          if (Array.isArray(this.nodeManager.nodes)) return this.nodeManager.nodes;
          // If it is a Map or object, convert to array
          if (typeof this.nodeManager.nodes.values === 'function') {
            return Array.from(this.nodeManager.nodes.values());
          }
          return Object.values(this.nodeManager.nodes);
        }
      }
      return [];
    }

    /**
     * Get all connections from the brain map or node manager.
     */
    _getAllConnections() {
      var source = this.brainMap || this.nodeManager;
      if (!source) return [];

      if (typeof source.getConnections === 'function') return source.getConnections();
      if (typeof source.getAllConnections === 'function') return source.getAllConnections();
      if (source.connections) {
        if (Array.isArray(source.connections)) return source.connections;
        if (typeof source.connections.values === 'function') {
          return Array.from(source.connections.values());
        }
        return Object.values(source.connections);
      }
      return [];
    }

    // ---- Private: UI ----

    /**
     * Create the dropdown results container.
     */
    _createDropdown() {
      if (!this.inputElement) return;

      this.dropdown = document.createElement('div');
      this.dropdown.className = 'os-search-dropdown';
      this.dropdown.style.display = 'none';

      // Insert dropdown right after the input (or its wrapper)
      var parent = this.inputElement.parentNode;
      if (parent) {
        parent.style.position = parent.style.position || 'relative';
        parent.appendChild(this.dropdown);
      } else {
        document.body.appendChild(this.dropdown);
      }
    }

    /**
     * Bind event handlers to the search input.
     */
    _bindEvents() {
      var self = this;

      this._boundOnInput = function () {
        self._onInput();
      };
      this._boundOnKeyDown = function (e) {
        self._onKeyDown(e);
      };
      this._boundOnBlur = function () {
        // Delay to allow click on dropdown items
        setTimeout(function () { self._hideDropdown(); }, 200);
      };
      this._boundOnDocClick = function (e) {
        if (
          self.dropdown &&
          !self.dropdown.contains(e.target) &&
          e.target !== self.inputElement
        ) {
          self._hideDropdown();
        }
      };

      this.inputElement.addEventListener('input', this._boundOnInput);
      this.inputElement.addEventListener('keydown', this._boundOnKeyDown);
      this.inputElement.addEventListener('blur', this._boundOnBlur);
      document.addEventListener('click', this._boundOnDocClick);
    }

    /**
     * Debounced input handler.
     */
    _onInput() {
      var self = this;
      if (this._debounceTimer) clearTimeout(this._debounceTimer);

      this._debounceTimer = setTimeout(function () {
        var query = self.inputElement.value;
        if (!query.trim()) {
          self.clearHighlight();
          self._hideDropdown();
          self.results = [];
          return;
        }

        var results = self.search(query);
        self.highlightResults(results);
        self._showDropdown(results, query);
      }, DEBOUNCE_MS);
    }

    /**
     * Keyboard navigation handler.
     */
    _onKeyDown(e) {
      if (!this.dropdown || this.dropdown.style.display === 'none') {
        if (e.key === 'Escape') {
          this.inputElement.blur();
        }
        return;
      }

      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          this._moveSelection(1);
          break;
        case 'ArrowUp':
          e.preventDefault();
          this._moveSelection(-1);
          break;
        case 'Enter':
          e.preventDefault();
          if (this.selectedIndex >= 0 && this.selectedIndex < this.results.length) {
            this._selectResult(this.results[this.selectedIndex]);
          } else if (this.results.length > 0) {
            // Jump to first result
            this._selectResult(this.results[0]);
          }
          break;
        case 'Escape':
          e.preventDefault();
          this._hideDropdown();
          this.clearHighlight();
          this.inputElement.blur();
          break;
      }
    }

    /**
     * Move the keyboard selection up or down.
     */
    _moveSelection(delta) {
      var total = this.results.length;
      if (total === 0) return;

      this.selectedIndex += delta;
      if (this.selectedIndex < 0) this.selectedIndex = total - 1;
      if (this.selectedIndex >= total) this.selectedIndex = 0;

      this._updateSelectionUI();
    }

    /**
     * Update the visual selection in the dropdown.
     */
    _updateSelectionUI() {
      if (!this.dropdown) return;
      var items = this.dropdown.querySelectorAll('.os-search-result-item');
      for (var i = 0; i < items.length; i++) {
        items[i].classList.toggle('os-search-result-item--selected', i === this.selectedIndex);
      }

      // Scroll selected item into view
      if (this.selectedIndex >= 0 && items[this.selectedIndex]) {
        items[this.selectedIndex].scrollIntoView({ block: 'nearest' });
      }
    }

    /**
     * Show the dropdown with search results.
     */
    _showDropdown(results, query) {
      if (!this.dropdown) return;

      this.dropdown.innerHTML = '';
      this.selectedIndex = -1;

      if (results.length === 0) {
        var empty = document.createElement('div');
        empty.className = 'os-search-no-results';
        empty.textContent = 'No results found for "' + query + '"';
        this.dropdown.appendChild(empty);
        this.dropdown.style.display = 'block';
        return;
      }

      var self = this;
      var maxVisible = 8;
      var shown = Math.min(results.length, maxVisible);

      for (var i = 0; i < shown; i++) {
        (function (node, index) {
          var item = document.createElement('div');
          item.className = 'os-search-result-item';
          item.setAttribute('data-index', index);

          var titleSpan = document.createElement('span');
          titleSpan.className = 'os-search-result-title';
          titleSpan.textContent = node.title || 'Untitled';
          item.appendChild(titleSpan);

          // Show tags if present
          if (node.tags && node.tags.length > 0) {
            var tagsSpan = document.createElement('span');
            tagsSpan.className = 'os-search-result-tags';
            tagsSpan.textContent = node.tags.slice(0, 3).join(', ');
            item.appendChild(tagsSpan);
          }

          // Show content snippet
          if (node.content) {
            var snippet = document.createElement('span');
            snippet.className = 'os-search-result-snippet';
            var text = node.content;
            if (text.length > 60) text = text.substring(0, 60) + '...';
            snippet.textContent = text;
            item.appendChild(snippet);
          }

          item.addEventListener('click', function () {
            self._selectResult(node);
          });

          item.addEventListener('mouseenter', function () {
            self.selectedIndex = index;
            self._updateSelectionUI();
          });

          self.dropdown.appendChild(item);
        })(results[i], i);
      }

      // Show count if more results
      if (results.length > maxVisible) {
        var more = document.createElement('div');
        more.className = 'os-search-more-results';
        more.textContent = '+ ' + (results.length - maxVisible) + ' more results';
        this.dropdown.appendChild(more);
      }

      this.dropdown.style.display = 'block';
    }

    /**
     * Hide the dropdown.
     */
    _hideDropdown() {
      if (this.dropdown) {
        this.dropdown.style.display = 'none';
      }
    }

    /**
     * Handle selecting a result: pan/zoom to the node.
     */
    _selectResult(node) {
      this._hideDropdown();

      var nodeId = node.id || node.nodeId;

      // Try to pan/zoom to the node via brainMap
      if (this.brainMap) {
        if (typeof this.brainMap.panToNode === 'function') {
          this.brainMap.panToNode(nodeId);
        } else if (typeof this.brainMap.zoomToNode === 'function') {
          this.brainMap.zoomToNode(nodeId);
        } else if (typeof this.brainMap.focusNode === 'function') {
          this.brainMap.focusNode(nodeId);
        }
      }

      // Highlight just this node
      this.highlightResults([node]);
    }
  }

  window.ObsidianSteroids.Search = Search;
})();
