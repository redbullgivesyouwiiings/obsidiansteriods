/**
 * ObsidianSteroids - Help Page Module
 * Interactive help with guided tours, flowcharts, and collapsible sections.
 */
(function () {
  'use strict';

  window.ObsidianSteroids = window.ObsidianSteroids || {};

  const SECTIONS = [
    {
      id: 'getting-started',
      title: 'Getting Started',
      icon: '&#9733;',
      steps: [
        'Launch ObsidianSteroids &mdash; the canvas loads automatically.',
        'Double-click anywhere on the canvas to create your first node.',
        'Type a title and press <kbd>Enter</kbd> to confirm.',
        'Drag from a node handle to another node to create a connection.',
        'Use the sidebar tabs to access different tools and views.'
      ],
      flowchart: {
        nodes: [
          { id: 'open', label: 'Open App', x: 50, y: 30 },
          { id: 'create', label: 'Double-click Canvas', x: 50, y: 100 },
          { id: 'title', label: 'Enter Title', x: 50, y: 170 },
          { id: 'connect', label: 'Drag to Connect', x: 50, y: 240 },
          { id: 'done', label: 'Brain Map Ready!', x: 50, y: 310 }
        ],
        edges: [
          { from: 'open', to: 'create' },
          { from: 'create', to: 'title' },
          { from: 'title', to: 'connect' },
          { from: 'connect', to: 'done' }
        ]
      }
    },
    {
      id: 'brain-map-basics',
      title: 'Brain Map Basics',
      icon: '&#128736;',
      steps: [
        '<strong>Create a node:</strong> Double-click on empty canvas space.',
        '<strong>Edit a node:</strong> Double-click an existing node to open its editor.',
        '<strong>Move a node:</strong> Click and drag a node to reposition it.',
        '<strong>Delete a node:</strong> Select a node and press <kbd>Delete</kbd> or <kbd>Backspace</kbd>.',
        '<strong>Connect nodes:</strong> Drag from one node\'s connection handle to another node.',
        '<strong>Pan canvas:</strong> Click and drag on empty space, or use middle mouse button.',
        '<strong>Zoom:</strong> Scroll wheel to zoom in/out. <kbd>Ctrl</kbd>+<kbd>0</kbd> to reset zoom.',
        '<strong>Select multiple:</strong> Hold <kbd>Shift</kbd> and click, or drag a selection box.'
      ],
      flowchart: {
        nodes: [
          { id: 'select', label: 'Select Node', x: 30, y: 30 },
          { id: 'edit', label: 'Edit Content', x: 180, y: 30 },
          { id: 'move', label: 'Drag to Move', x: 30, y: 110 },
          { id: 'connect', label: 'Drag Handle', x: 180, y: 110 },
          { id: 'link', label: 'Connection Made', x: 105, y: 190 }
        ],
        edges: [
          { from: 'select', to: 'edit' },
          { from: 'select', to: 'move' },
          { from: 'select', to: 'connect' },
          { from: 'connect', to: 'link' }
        ]
      }
    },
    {
      id: 'customization',
      title: 'Customization',
      icon: '&#127912;',
      steps: [
        'Open the <strong>Color Customizer</strong> from the sidebar settings panel.',
        'Choose a preset theme: Midnight, Obsidian, Forest, Crimson, or Ocean.',
        'Click any color swatch to fine-tune individual colors.',
        'Customize node default colors, canvas background, grid, and accent colors.',
        'Your theme is saved automatically and persists across sessions.'
      ],
      flowchart: {
        nodes: [
          { id: 'open', label: 'Open Settings', x: 50, y: 30 },
          { id: 'preset', label: 'Pick Preset', x: 30, y: 110 },
          { id: 'custom', label: 'Custom Colors', x: 170, y: 110 },
          { id: 'save', label: 'Auto-Saved', x: 100, y: 190 }
        ],
        edges: [
          { from: 'open', to: 'preset' },
          { from: 'open', to: 'custom' },
          { from: 'preset', to: 'save' },
          { from: 'custom', to: 'save' }
        ]
      }
    },
    {
      id: 'excel-dependencies',
      title: 'Excel Dependencies',
      icon: '&#128202;',
      steps: [
        'Switch to the <strong>Excel</strong> tab in the sidebar.',
        'Import a CSV or Excel file with dependency data.',
        'Map columns to node properties (title, parent, tags, etc.).',
        'Dependencies are automatically converted to connections on the brain map.',
        'Edit dependencies in the table view; changes sync to the canvas.',
        'Export the dependency table back to CSV at any time.'
      ],
      flowchart: {
        nodes: [
          { id: 'tab', label: 'Excel Tab', x: 50, y: 30 },
          { id: 'import', label: 'Import File', x: 50, y: 100 },
          { id: 'map', label: 'Map Columns', x: 50, y: 170 },
          { id: 'sync', label: 'Synced to Canvas', x: 50, y: 240 }
        ],
        edges: [
          { from: 'tab', to: 'import' },
          { from: 'import', to: 'map' },
          { from: 'map', to: 'sync' }
        ]
      }
    },
    {
      id: 'keyboard-shortcuts',
      title: 'Keyboard Shortcuts',
      icon: '&#9000;',
      shortcuts: [
        { keys: ['Ctrl', 'N'], action: 'New brain map' },
        { keys: ['Ctrl', 'S'], action: 'Save brain map' },
        { keys: ['Ctrl', 'O'], action: 'Open brain map' },
        { keys: ['Ctrl', 'Z'], action: 'Undo' },
        { keys: ['Ctrl', 'Shift', 'Z'], action: 'Redo' },
        { keys: ['Ctrl', 'C'], action: 'Copy selected nodes' },
        { keys: ['Ctrl', 'V'], action: 'Paste nodes' },
        { keys: ['Ctrl', 'A'], action: 'Select all nodes' },
        { keys: ['Ctrl', 'F'], action: 'Open search' },
        { keys: ['Delete'], action: 'Delete selected' },
        { keys: ['Escape'], action: 'Deselect / Close panel' },
        { keys: ['Space'], action: 'Hold to pan canvas' },
        { keys: ['Ctrl', '+'], action: 'Zoom in' },
        { keys: ['Ctrl', '-'], action: 'Zoom out' },
        { keys: ['Ctrl', '0'], action: 'Reset zoom' },
        { keys: ['Tab'], action: 'Cycle through tabs' },
        { keys: ['F1'], action: 'Toggle help page' },
        { keys: ['Ctrl', 'E'], action: 'Export brain map' },
        { keys: ['Ctrl', 'I'], action: 'Import brain map' },
        { keys: ['Ctrl', 'Shift', 'T'], action: 'Toggle theme' }
      ],
      steps: []
    },
    {
      id: 'import-export',
      title: 'Import / Export',
      icon: '&#128229;',
      steps: [
        'Press <kbd>Ctrl</kbd>+<kbd>E</kbd> or use File &rarr; Export to save your map.',
        'Supported export formats: <strong>JSON</strong>, <strong>PNG</strong>, <strong>SVG</strong>.',
        'JSON preserves all data including images, tags, and positions.',
        'PNG/SVG exports a visual snapshot of the current canvas view.',
        'Press <kbd>Ctrl</kbd>+<kbd>I</kbd> or use File &rarr; Import to load a saved map.',
        'Drag and drop a JSON file onto the canvas to import directly.'
      ],
      flowchart: {
        nodes: [
          { id: 'map', label: 'Your Brain Map', x: 80, y: 30 },
          { id: 'json', label: 'JSON (full data)', x: 20, y: 120 },
          { id: 'png', label: 'PNG (image)', x: 140, y: 120 },
          { id: 'svg', label: 'SVG (vector)', x: 260, y: 120 },
          { id: 'share', label: 'Share / Backup', x: 140, y: 210 }
        ],
        edges: [
          { from: 'map', to: 'json' },
          { from: 'map', to: 'png' },
          { from: 'map', to: 'svg' },
          { from: 'json', to: 'share' },
          { from: 'png', to: 'share' },
          { from: 'svg', to: 'share' }
        ]
      }
    },
    {
      id: 'tips-tricks',
      title: 'Tips & Tricks',
      icon: '&#128161;',
      steps: [
        '<strong>Quick connect:</strong> Hold <kbd>Shift</kbd> while clicking two nodes in sequence to connect them.',
        '<strong>Color coding:</strong> Right-click a node to quickly assign a color from the palette.',
        '<strong>Tag filtering:</strong> Use the search bar with <code>tag:keyword</code> to filter by tags.',
        '<strong>Connected search:</strong> Type <code>connected:NodeName</code> to find linked nodes.',
        '<strong>Minimap:</strong> Click anywhere on the minimap to instantly pan to that area.',
        '<strong>Auto-layout:</strong> Press the layout button in the toolbar to auto-arrange nodes.',
        '<strong>Snap to grid:</strong> Hold <kbd>Ctrl</kbd> while dragging to snap node positions to the grid.',
        '<strong>Bulk operations:</strong> Select multiple nodes, then right-click for batch color, tag, or delete.',
        '<strong>Image nodes:</strong> Drag an image file onto a node to attach it.',
        '<strong>Markdown:</strong> Node content supports basic Markdown formatting.'
      ],
      flowchart: null
    }
  ];

  const TOUR_STEPS = [
    {
      selector: '[data-tour="tab-bar"], .tab-bar, #tab-bar',
      title: 'Tab Bar',
      description: 'Switch between Brain Map, Excel, and Settings views using these tabs.',
      position: 'bottom'
    },
    {
      selector: '[data-tour="toolbar"], .toolbar, #toolbar',
      title: 'Toolbar',
      description: 'Access tools like add node, connect, undo/redo, zoom, and layout controls.',
      position: 'bottom'
    },
    {
      selector: '[data-tour="canvas"], .canvas-container, #canvas, canvas',
      title: 'Canvas',
      description: 'This is your brain map workspace. Double-click to create nodes, drag to connect them.',
      position: 'center'
    },
    {
      selector: '[data-tour="sidebar"], .sidebar, #sidebar',
      title: 'Sidebar',
      description: 'View and edit node properties, tags, images, and settings here.',
      position: 'left'
    },
    {
      selector: '[data-tour="search"], .search-container, #search-input',
      title: 'Search',
      description: 'Search for nodes by title, content, or tags. Supports tag: and connected: syntax.',
      position: 'bottom'
    },
    {
      selector: '[data-tour="minimap"], .minimap, #minimap',
      title: 'Minimap',
      description: 'See an overview of your entire brain map. Click to navigate quickly.',
      position: 'left'
    },
    {
      selector: '[data-tour="color-customizer"], .color-customizer, #color-customizer',
      title: 'Color Customizer',
      description: 'Personalize your workspace with preset themes or custom colors.',
      position: 'left'
    }
  ];

  class HelpPage {
    constructor() {
      this.container = null;
      this.tourActive = false;
      this.tourStep = -1;
      this.tourOverlay = null;
      this.expandedSections = new Set(['getting-started']);
    }

    /**
     * Initialize with a DOM container element.
     */
    init(container) {
      this.container = container;
      this.render();
    }

    /**
     * Render the full help page into the container.
     */
    render() {
      if (!this.container) return;

      this.container.innerHTML = '';
      this.container.classList.add('os-help-page');

      // Header
      var header = document.createElement('div');
      header.className = 'os-help-header';
      header.innerHTML =
        '<h1 class="os-help-title">ObsidianSteroids Help</h1>' +
        '<p class="os-help-subtitle">Everything you need to master your brain maps.</p>' +
        '<button class="os-help-tour-btn" id="os-start-tour">' +
        '<span class="os-help-tour-icon">&#9654;</span> Quick Tour</button>';
      this.container.appendChild(header);

      var self = this;
      header.querySelector('#os-start-tour').addEventListener('click', function () {
        self.startTour();
      });

      // Sections
      var sectionsWrap = document.createElement('div');
      sectionsWrap.className = 'os-help-sections';

      for (var i = 0; i < SECTIONS.length; i++) {
        sectionsWrap.appendChild(this._renderSection(SECTIONS[i]));
      }

      this.container.appendChild(sectionsWrap);
    }

    /**
     * Render a single help section.
     */
    _renderSection(section) {
      var self = this;
      var isExpanded = this.expandedSections.has(section.id);

      var el = document.createElement('div');
      el.className = 'os-help-section' + (isExpanded ? ' os-help-section--expanded' : '');
      el.setAttribute('data-section', section.id);

      // Section header (toggle)
      var headerBtn = document.createElement('button');
      headerBtn.className = 'os-help-section-header';
      headerBtn.innerHTML =
        '<span class="os-help-section-icon">' + section.icon + '</span>' +
        '<span class="os-help-section-title">' + section.title + '</span>' +
        '<span class="os-help-section-chevron">&#9660;</span>';

      headerBtn.addEventListener('click', function () {
        var sectionEl = el;
        var expanded = sectionEl.classList.toggle('os-help-section--expanded');
        if (expanded) {
          self.expandedSections.add(section.id);
        } else {
          self.expandedSections.delete(section.id);
        }
      });

      el.appendChild(headerBtn);

      // Section body
      var body = document.createElement('div');
      body.className = 'os-help-section-body';

      // Keyboard shortcuts section uses a table
      if (section.id === 'keyboard-shortcuts' && section.shortcuts) {
        body.appendChild(this._renderShortcutTable(section.shortcuts));
      }

      // Step-by-step instructions
      if (section.steps && section.steps.length > 0) {
        var stepsOl = document.createElement('ol');
        stepsOl.className = 'os-help-steps';
        for (var j = 0; j < section.steps.length; j++) {
          var li = document.createElement('li');
          li.className = 'os-help-step';
          li.innerHTML = '<span class="os-help-step-num">' + (j + 1) + '</span>' +
            '<span class="os-help-step-text">' + section.steps[j] + '</span>';
          stepsOl.appendChild(li);
        }
        body.appendChild(stepsOl);
      }

      // Inline SVG flowchart
      if (section.flowchart) {
        body.appendChild(this._renderFlowchart(section.flowchart));
      }

      el.appendChild(body);
      return el;
    }

    /**
     * Render an SVG flowchart diagram.
     */
    _renderFlowchart(chart) {
      var wrap = document.createElement('div');
      wrap.className = 'os-help-flowchart-wrap';

      var nodeW = 130;
      var nodeH = 36;

      // Compute SVG dimensions
      var maxX = 0;
      var maxY = 0;
      var nodeMap = {};
      for (var i = 0; i < chart.nodes.length; i++) {
        var n = chart.nodes[i];
        nodeMap[n.id] = n;
        if (n.x + nodeW > maxX) maxX = n.x + nodeW;
        if (n.y + nodeH > maxY) maxY = n.y + nodeH;
      }

      var svgW = maxX + 40;
      var svgH = maxY + 40;

      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'os-help-flowchart');
      svg.setAttribute('viewBox', '0 0 ' + svgW + ' ' + svgH);
      svg.setAttribute('width', '100%');
      svg.setAttribute('height', svgH);

      // Arrowhead marker
      var defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      var marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
      marker.setAttribute('id', 'os-fc-arrow');
      marker.setAttribute('viewBox', '0 0 10 10');
      marker.setAttribute('refX', '10');
      marker.setAttribute('refY', '5');
      marker.setAttribute('markerWidth', '8');
      marker.setAttribute('markerHeight', '8');
      marker.setAttribute('orient', 'auto-start-reverse');
      var arrowPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      arrowPath.setAttribute('d', 'M 0 0 L 10 5 L 0 10 z');
      arrowPath.setAttribute('fill', '#7c8aff');
      marker.appendChild(arrowPath);
      defs.appendChild(marker);
      svg.appendChild(defs);

      // Edges
      for (var e = 0; e < chart.edges.length; e++) {
        var edge = chart.edges[e];
        var fromNode = nodeMap[edge.from];
        var toNode = nodeMap[edge.to];
        if (!fromNode || !toNode) continue;

        var x1 = fromNode.x + nodeW / 2;
        var y1 = fromNode.y + nodeH;
        var x2 = toNode.x + nodeW / 2;
        var y2 = toNode.y;

        var line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', x1);
        line.setAttribute('y1', y1);
        line.setAttribute('x2', x2);
        line.setAttribute('y2', y2);
        line.setAttribute('class', 'os-fc-edge');
        line.setAttribute('marker-end', 'url(#os-fc-arrow)');
        svg.appendChild(line);
      }

      // Nodes
      for (var k = 0; k < chart.nodes.length; k++) {
        var nd = chart.nodes[k];
        var g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'os-fc-node');

        var rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', nd.x);
        rect.setAttribute('y', nd.y);
        rect.setAttribute('width', nodeW);
        rect.setAttribute('height', nodeH);
        rect.setAttribute('rx', '6');
        g.appendChild(rect);

        var text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('x', nd.x + nodeW / 2);
        text.setAttribute('y', nd.y + nodeH / 2 + 5);
        text.setAttribute('text-anchor', 'middle');
        text.textContent = nd.label;
        g.appendChild(text);

        svg.appendChild(g);
      }

      wrap.appendChild(svg);
      return wrap;
    }

    /**
     * Render the keyboard shortcuts table.
     */
    _renderShortcutTable(shortcuts) {
      var table = document.createElement('table');
      table.className = 'os-help-shortcuts-table';

      var thead = document.createElement('thead');
      thead.innerHTML = '<tr><th>Shortcut</th><th>Action</th></tr>';
      table.appendChild(thead);

      var tbody = document.createElement('tbody');
      for (var i = 0; i < shortcuts.length; i++) {
        var s = shortcuts[i];
        var tr = document.createElement('tr');
        var keysHtml = '';
        for (var k = 0; k < s.keys.length; k++) {
          if (k > 0) keysHtml += ' <span class="os-key-plus">+</span> ';
          keysHtml += '<kbd>' + s.keys[k] + '</kbd>';
        }
        tr.innerHTML = '<td class="os-shortcut-keys">' + keysHtml + '</td>' +
          '<td class="os-shortcut-action">' + s.action + '</td>';
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      return table;
    }

    // ---- Interactive Tour ----

    /**
     * Start the interactive quick tour.
     */
    startTour() {
      if (this.tourActive) return;
      this.tourActive = true;
      this.tourStep = -1;
      this._createTourOverlay();
      this.showStep(0);
    }

    /**
     * Show a specific tour step by index.
     */
    showStep(stepIndex) {
      if (stepIndex < 0 || stepIndex >= TOUR_STEPS.length) {
        this._endTour();
        return;
      }
      this.tourStep = stepIndex;
      var step = TOUR_STEPS[stepIndex];
      var target = document.querySelector(step.selector);

      this._updateOverlay(target, step);
    }

    /**
     * Create the tour overlay DOM structure.
     */
    _createTourOverlay() {
      // Remove any existing overlay
      this._removeTourOverlay();

      var overlay = document.createElement('div');
      overlay.className = 'os-tour-overlay';
      overlay.id = 'os-tour-overlay';

      // Backdrop (4 pieces around the highlight)
      overlay.innerHTML =
        '<div class="os-tour-backdrop os-tour-backdrop--top"></div>' +
        '<div class="os-tour-backdrop os-tour-backdrop--left"></div>' +
        '<div class="os-tour-backdrop os-tour-backdrop--right"></div>' +
        '<div class="os-tour-backdrop os-tour-backdrop--bottom"></div>' +
        '<div class="os-tour-highlight"></div>' +
        '<div class="os-tour-tooltip">' +
        '  <div class="os-tour-tooltip-arrow"></div>' +
        '  <div class="os-tour-tooltip-title"></div>' +
        '  <div class="os-tour-tooltip-desc"></div>' +
        '  <div class="os-tour-tooltip-footer">' +
        '    <span class="os-tour-step-indicator"></span>' +
        '    <div class="os-tour-tooltip-actions">' +
        '      <button class="os-tour-btn os-tour-btn--skip">Skip</button>' +
        '      <button class="os-tour-btn os-tour-btn--prev">Prev</button>' +
        '      <button class="os-tour-btn os-tour-btn--next">Next</button>' +
        '    </div>' +
        '  </div>' +
        '</div>';

      document.body.appendChild(overlay);
      this.tourOverlay = overlay;

      var self = this;
      overlay.querySelector('.os-tour-btn--skip').addEventListener('click', function () {
        self._endTour();
      });
      overlay.querySelector('.os-tour-btn--prev').addEventListener('click', function () {
        self.showStep(self.tourStep - 1);
      });
      overlay.querySelector('.os-tour-btn--next').addEventListener('click', function () {
        self.showStep(self.tourStep + 1);
      });

      // Escape to close
      this._tourKeyHandler = function (e) {
        if (e.key === 'Escape') self._endTour();
      };
      document.addEventListener('keydown', this._tourKeyHandler);
    }

    /**
     * Update overlay position and content for a step.
     */
    _updateOverlay(target, step) {
      if (!this.tourOverlay) return;

      var highlight = this.tourOverlay.querySelector('.os-tour-highlight');
      var tooltip = this.tourOverlay.querySelector('.os-tour-tooltip');
      var bTop = this.tourOverlay.querySelector('.os-tour-backdrop--top');
      var bLeft = this.tourOverlay.querySelector('.os-tour-backdrop--left');
      var bRight = this.tourOverlay.querySelector('.os-tour-backdrop--right');
      var bBottom = this.tourOverlay.querySelector('.os-tour-backdrop--bottom');

      var padding = 8;
      var rect;

      if (target) {
        rect = target.getBoundingClientRect();
      } else {
        // Fallback: center of screen
        rect = {
          top: window.innerHeight / 2 - 50,
          left: window.innerWidth / 2 - 100,
          width: 200,
          height: 100,
          right: window.innerWidth / 2 + 100,
          bottom: window.innerHeight / 2 + 50
        };
      }

      var hTop = rect.top - padding;
      var hLeft = rect.left - padding;
      var hWidth = rect.width + padding * 2;
      var hHeight = rect.height + padding * 2;

      highlight.style.top = hTop + 'px';
      highlight.style.left = hLeft + 'px';
      highlight.style.width = hWidth + 'px';
      highlight.style.height = hHeight + 'px';

      // Position backdrop pieces around the highlight cutout
      var winW = window.innerWidth;
      var winH = window.innerHeight;

      bTop.style.top = '0';
      bTop.style.left = '0';
      bTop.style.width = winW + 'px';
      bTop.style.height = Math.max(0, hTop) + 'px';

      bBottom.style.top = (hTop + hHeight) + 'px';
      bBottom.style.left = '0';
      bBottom.style.width = winW + 'px';
      bBottom.style.height = Math.max(0, winH - hTop - hHeight) + 'px';

      bLeft.style.top = hTop + 'px';
      bLeft.style.left = '0';
      bLeft.style.width = Math.max(0, hLeft) + 'px';
      bLeft.style.height = hHeight + 'px';

      bRight.style.top = hTop + 'px';
      bRight.style.left = (hLeft + hWidth) + 'px';
      bRight.style.width = Math.max(0, winW - hLeft - hWidth) + 'px';
      bRight.style.height = hHeight + 'px';

      // Tooltip content
      tooltip.querySelector('.os-tour-tooltip-title').textContent = step.title;
      tooltip.querySelector('.os-tour-tooltip-desc').textContent = step.description;
      tooltip.querySelector('.os-tour-step-indicator').textContent =
        (this.tourStep + 1) + ' / ' + TOUR_STEPS.length;

      // Tooltip position
      var tooltipW = 300;
      var tooltipH = 160;
      var tLeft, tTop;

      if (step.position === 'bottom') {
        tLeft = hLeft + hWidth / 2 - tooltipW / 2;
        tTop = hTop + hHeight + 16;
      } else if (step.position === 'left') {
        tLeft = hLeft - tooltipW - 16;
        tTop = hTop + hHeight / 2 - tooltipH / 2;
      } else if (step.position === 'right') {
        tLeft = hLeft + hWidth + 16;
        tTop = hTop + hHeight / 2 - tooltipH / 2;
      } else {
        // center
        tLeft = hLeft + hWidth / 2 - tooltipW / 2;
        tTop = hTop + hHeight / 2 - tooltipH / 2;
      }

      // Clamp to viewport
      if (tLeft < 10) tLeft = 10;
      if (tLeft + tooltipW > winW - 10) tLeft = winW - tooltipW - 10;
      if (tTop < 10) tTop = 10;
      if (tTop + tooltipH > winH - 10) tTop = winH - tooltipH - 10;

      tooltip.style.left = tLeft + 'px';
      tooltip.style.top = tTop + 'px';

      // Button states
      var prevBtn = this.tourOverlay.querySelector('.os-tour-btn--prev');
      var nextBtn = this.tourOverlay.querySelector('.os-tour-btn--next');
      prevBtn.disabled = this.tourStep === 0;
      nextBtn.textContent = this.tourStep === TOUR_STEPS.length - 1 ? 'Finish' : 'Next';
    }

    /**
     * End the tour and remove overlay.
     */
    _endTour() {
      this.tourActive = false;
      this.tourStep = -1;
      this._removeTourOverlay();
      if (this._tourKeyHandler) {
        document.removeEventListener('keydown', this._tourKeyHandler);
        this._tourKeyHandler = null;
      }
    }

    /**
     * Remove the tour overlay from the DOM.
     */
    _removeTourOverlay() {
      var existing = document.getElementById('os-tour-overlay');
      if (existing) existing.remove();
      this.tourOverlay = null;
    }
  }

  window.ObsidianSteroids.HelpPage = HelpPage;
})();
