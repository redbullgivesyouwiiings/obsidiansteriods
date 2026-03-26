/**
 * ExcelView - Renders the Excel dependency visualization tab.
 * Force-directed graph, file upload dropzone, data table, and dependency analysis UI.
 * Attaches to window.ObsidianSteroids namespace.
 */
(function () {
  'use strict';

  // Distinct colors for sheets
  const SHEET_COLORS = [
    '#4fc3f7', '#81c784', '#ffb74d', '#e57373', '#ba68c8',
    '#4dd0e1', '#aed581', '#ff8a65', '#f06292', '#9575cd',
    '#26c6da', '#dce775', '#ffa726', '#ef5350', '#ab47bc',
    '#29b6f6', '#66bb6a', '#ffa000', '#ec407a', '#7e57c2'
  ];

  class ExcelView {
    constructor() {
      this._container = null;
      this._parser = null;
      this._files = [];       // { file, sheets[] }
      this._allSheets = [];   // flattened sheets with fileIndex
      this._depGraph = null;  // { nodes, links }
      this._canvas = null;
      this._ctx = null;
      this._tableContainer = null;
      this._selectedSheet = -1;

      // Force layout state
      this._nodes = [];
      this._links = [];
      this._animFrame = null;
      this._isDragging = false;
      this._dragNode = null;
      this._hoverNode = null;
      this._hoverLink = null;
      this._mouseX = 0;
      this._mouseY = 0;
      this._layoutIterations = 0;
    }

    /**
     * Initialize the view with a DOM container.
     * @param {HTMLElement} container
     */
    init(container) {
      this._container = container;
      this._parser = new window.ObsidianSteroids.ExcelParser();
      this._render();
    }

    /**
     * Build the entire UI.
     */
    _render() {
      this._container.innerHTML = '';
      this._container.classList.add('excel-view');

      // ── Top toolbar ──
      const toolbar = document.createElement('div');
      toolbar.className = 'excel-toolbar';

      const analyzeBtn = document.createElement('button');
      analyzeBtn.className = 'excel-btn excel-btn-primary';
      analyzeBtn.textContent = 'Analyze';
      analyzeBtn.addEventListener('click', () => this.analyze());

      const clearBtn = document.createElement('button');
      clearBtn.className = 'excel-btn excel-btn-danger';
      clearBtn.textContent = 'Clear All';
      clearBtn.addEventListener('click', () => this.clear());

      toolbar.appendChild(analyzeBtn);
      toolbar.appendChild(clearBtn);
      this._container.appendChild(toolbar);

      // ── Main layout ──
      const mainLayout = document.createElement('div');
      mainLayout.className = 'excel-main-layout';

      // Left sidebar: dropzone + file list
      const sidebar = document.createElement('div');
      sidebar.className = 'excel-sidebar';

      // Dropzone
      const dropzone = document.createElement('div');
      dropzone.className = 'excel-dropzone';
      dropzone.innerHTML =
        '<div class="excel-dropzone-icon">&#128462;</div>' +
        '<div class="excel-dropzone-text">Drop CSV / XLSX files here</div>' +
        '<div class="excel-dropzone-sub">or click to browse</div>';

      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.multiple = true;
      fileInput.accept = '.csv,.xlsx,.tsv,.txt';
      fileInput.style.display = 'none';

      dropzone.addEventListener('click', () => fileInput.click());
      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('excel-dropzone-over');
      });
      dropzone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('excel-dropzone-over');
      });
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('excel-dropzone-over');
        const files = e.dataTransfer.files;
        for (let i = 0; i < files.length; i++) {
          this.addFile(files[i]);
        }
      });
      fileInput.addEventListener('change', () => {
        for (let i = 0; i < fileInput.files.length; i++) {
          this.addFile(fileInput.files[i]);
        }
        fileInput.value = '';
      });

      sidebar.appendChild(dropzone);
      sidebar.appendChild(fileInput);

      // File list
      const fileListLabel = document.createElement('div');
      fileListLabel.className = 'excel-section-label';
      fileListLabel.textContent = 'Uploaded Files';
      sidebar.appendChild(fileListLabel);

      this._fileList = document.createElement('div');
      this._fileList.className = 'excel-file-list';
      sidebar.appendChild(this._fileList);

      // Analysis info panel
      this._infoPanel = document.createElement('div');
      this._infoPanel.className = 'excel-info-panel';
      sidebar.appendChild(this._infoPanel);

      mainLayout.appendChild(sidebar);

      // Right area: canvas + table
      const content = document.createElement('div');
      content.className = 'excel-content';

      // Canvas container
      const canvasContainer = document.createElement('div');
      canvasContainer.className = 'excel-canvas-container';

      this._canvas = document.createElement('canvas');
      this._canvas.className = 'excel-canvas';
      canvasContainer.appendChild(this._canvas);

      this._tooltip = document.createElement('div');
      this._tooltip.className = 'excel-tooltip';
      this._tooltip.style.display = 'none';
      canvasContainer.appendChild(this._tooltip);

      content.appendChild(canvasContainer);

      // Table container
      this._tableContainer = document.createElement('div');
      this._tableContainer.className = 'excel-table-container';
      this._tableContainer.innerHTML = '<div class="excel-table-placeholder">Select a sheet node to view its data</div>';
      content.appendChild(this._tableContainer);

      mainLayout.appendChild(content);
      this._container.appendChild(mainLayout);

      // Canvas event handlers
      this._setupCanvasEvents();
      this._resizeCanvas();
      window.addEventListener('resize', () => this._resizeCanvas());
    }

    /**
     * Add and parse a file.
     * @param {File} file
     */
    async addFile(file) {
      try {
        const sheets = await this._parser.parseFile(file);
        const fileIndex = this._files.length;
        this._files.push({ file, sheets });

        for (const sheet of sheets) {
          this._allSheets.push({
            ...sheet,
            fileIndex,
            fileName: file.name
          });
        }

        this._renderFileList();
      } catch (err) {
        this._showError('Error parsing "' + file.name + '": ' + err.message);
      }
    }

    /**
     * Remove a file by index.
     * @param {number} index
     */
    removeFile(index) {
      if (index < 0 || index >= this._files.length) return;

      this._files.splice(index, 1);

      // Rebuild allSheets
      this._allSheets = [];
      for (let i = 0; i < this._files.length; i++) {
        for (const sheet of this._files[i].sheets) {
          this._allSheets.push({
            ...sheet,
            fileIndex: i,
            fileName: this._files[i].file.name
          });
        }
      }

      this._depGraph = null;
      this._selectedSheet = -1;
      this._renderFileList();
      this._clearCanvas();
      this._tableContainer.innerHTML = '<div class="excel-table-placeholder">Select a sheet node to view its data</div>';
    }

    /**
     * Run dependency analysis and render the graph.
     */
    analyze() {
      if (this._allSheets.length === 0) {
        this._showError('No files loaded. Add CSV or XLSX files first.');
        return;
      }

      this._depGraph = this._parser.findDependencies(this._allSheets);
      this._renderInfoPanel();
      this.renderGraph();
    }

    /**
     * Render the dependency graph on the canvas.
     */
    renderGraph() {
      if (!this._depGraph) return;

      this._resizeCanvas();

      const w = this._canvas.width;
      const h = this._canvas.height;

      // Initialize node positions for force layout
      this._nodes = this._depGraph.nodes.map((n, i) => {
        const angle = (2 * Math.PI * i) / this._depGraph.nodes.length;
        const radius = Math.min(w, h) * 0.3;
        return {
          ...n,
          x: w / 2 + radius * Math.cos(angle),
          y: h / 2 + radius * Math.sin(angle),
          vx: 0,
          vy: 0,
          color: SHEET_COLORS[i % SHEET_COLORS.length],
          width: Math.max(120, n.label.length * 9 + 40),
          height: 50
        };
      });

      this._links = this._depGraph.links.map(l => ({ ...l }));
      this._layoutIterations = 0;

      // Start force simulation
      if (this._animFrame) cancelAnimationFrame(this._animFrame);
      this._runForceLayout();
    }

    /**
     * Render the data table for a sheet.
     * @param {number} sheetIndex - index into this._allSheets
     */
    renderTable(sheetIndex) {
      if (sheetIndex < 0 || sheetIndex >= this._allSheets.length) return;

      this._selectedSheet = sheetIndex;
      const sheet = this._allSheets[sheetIndex];
      const color = SHEET_COLORS[sheetIndex % SHEET_COLORS.length];

      let html = '<div class="excel-table-header">' +
        '<span class="excel-sheet-badge" style="background:' + color + '">' + this._escHtml(sheet.sheetName) + '</span>' +
        '<span class="excel-table-info">' + sheet.rows.length + ' rows, ' + sheet.headers.length + ' columns' +
        ' &mdash; ' + this._escHtml(sheet.fileName) + '</span></div>';

      html += '<div class="excel-table-scroll"><table class="excel-table"><thead><tr>';
      html += '<th class="excel-row-num">#</th>';
      for (const h of sheet.headers) {
        html += '<th>' + this._escHtml(h) + '</th>';
      }
      html += '</tr></thead><tbody>';

      const maxRows = Math.min(sheet.rows.length, 500);
      for (let i = 0; i < maxRows; i++) {
        html += '<tr>';
        html += '<td class="excel-row-num">' + (i + 1) + '</td>';
        for (let j = 0; j < sheet.headers.length; j++) {
          const val = sheet.rows[i] && sheet.rows[i][j] != null ? sheet.rows[i][j] : '';
          html += '<td>' + this._escHtml(val) + '</td>';
        }
        html += '</tr>';
      }

      if (sheet.rows.length > 500) {
        html += '<tr><td colspan="' + (sheet.headers.length + 1) + '" class="excel-table-truncated">' +
          'Showing first 500 of ' + sheet.rows.length + ' rows</td></tr>';
      }

      html += '</tbody></table></div>';
      this._tableContainer.innerHTML = html;
    }

    /**
     * Clear all data and reset the view.
     */
    clear() {
      this._files = [];
      this._allSheets = [];
      this._depGraph = null;
      this._selectedSheet = -1;
      this._nodes = [];
      this._links = [];
      if (this._animFrame) {
        cancelAnimationFrame(this._animFrame);
        this._animFrame = null;
      }
      this._renderFileList();
      this._clearCanvas();
      this._infoPanel.innerHTML = '';
      this._tableContainer.innerHTML = '<div class="excel-table-placeholder">Select a sheet node to view its data</div>';
    }

    // ─── Force-Directed Layout ─────────────────────────────────────

    _runForceLayout() {
      const maxIterations = 300;
      const coolingFactor = 0.98;
      const repulsion = 8000;
      const attraction = 0.005;
      const centerGravity = 0.01;
      const damping = 0.9;
      const w = this._canvas.width;
      const h = this._canvas.height;
      const cx = w / 2;
      const cy = h / 2;

      const step = () => {
        this._layoutIterations++;
        const temperature = Math.pow(coolingFactor, this._layoutIterations);

        // Repulsion between nodes
        for (let i = 0; i < this._nodes.length; i++) {
          for (let j = i + 1; j < this._nodes.length; j++) {
            const a = this._nodes[i];
            const b = this._nodes[j];
            let dx = a.x - b.x;
            let dy = a.y - b.y;
            let dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 1) { dx = 1; dy = 1; dist = 1.414; }

            const force = repulsion / (dist * dist);
            const fx = (dx / dist) * force * temperature;
            const fy = (dy / dist) * force * temperature;

            a.vx += fx;
            a.vy += fy;
            b.vx -= fx;
            b.vy -= fy;
          }
        }

        // Attraction along links
        for (const link of this._links) {
          const a = this._nodes[link.source];
          const b = this._nodes[link.target];
          if (!a || !b) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const strength = attraction * (1 + Math.min(link.strength, 20) * 0.1);
          const force = dist * strength * temperature;

          const fx = (dx / (dist || 1)) * force;
          const fy = (dy / (dist || 1)) * force;

          a.vx += fx;
          a.vy += fy;
          b.vx -= fx;
          b.vy -= fy;
        }

        // Center gravity
        for (const node of this._nodes) {
          node.vx += (cx - node.x) * centerGravity;
          node.vy += (cy - node.y) * centerGravity;
        }

        // Apply velocities
        for (const node of this._nodes) {
          if (node === this._dragNode) continue;
          node.vx *= damping;
          node.vy *= damping;
          node.x += node.vx;
          node.y += node.vy;

          // Boundary constraints
          const pad = 30;
          node.x = Math.max(pad + node.width / 2, Math.min(w - pad - node.width / 2, node.x));
          node.y = Math.max(pad + node.height / 2, Math.min(h - pad - node.height / 2, node.y));
        }

        this._drawGraph();

        if (this._layoutIterations < maxIterations || this._isDragging) {
          this._animFrame = requestAnimationFrame(step);
        }
      };

      this._animFrame = requestAnimationFrame(step);
    }

    _drawGraph() {
      const ctx = this._canvas.getContext('2d');
      const w = this._canvas.width;
      const h = this._canvas.height;

      ctx.clearRect(0, 0, w, h);

      // Draw grid background
      ctx.strokeStyle = 'rgba(255,255,255,0.03)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 40) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 0; y < h; y += 40) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }

      // Draw links
      for (let li = 0; li < this._links.length; li++) {
        const link = this._links[li];
        const a = this._nodes[link.source];
        const b = this._nodes[link.target];
        if (!a || !b) continue;

        const isHover = this._hoverLink === li;
        const alpha = isHover ? 0.9 : 0.4 + Math.min(link.strength, 20) * 0.025;
        const lineWidth = isHover ? 3 : 1 + Math.min(link.strength, 20) * 0.15;

        // Line color from source node
        ctx.strokeStyle = this._hexToRgba(a.color, alpha);
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // Dots along the line for matching headers
        if (link.matchingHeaders && link.matchingHeaders.length > 0) {
          const count = link.matchingHeaders.length;
          for (let di = 0; di < count; di++) {
            const t = (di + 1) / (count + 1);
            const dx = a.x + (b.x - a.x) * t;
            const dy = a.y + (b.y - a.y) * t;
            ctx.fillStyle = link.matchingHeaders[di].fuzzy
              ? 'rgba(255,235,59,0.8)'
              : 'rgba(255,255,255,0.9)';
            ctx.beginPath();
            ctx.arc(dx, dy, isHover ? 5 : 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Strength label at midpoint
        if (isHover || link.strength >= 5) {
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          ctx.fillStyle = 'rgba(255,255,255,0.7)';
          ctx.font = '11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('str: ' + link.strength, mx, my - 8);
        }
      }

      // Draw nodes
      for (let ni = 0; ni < this._nodes.length; ni++) {
        const node = this._nodes[ni];
        const isHover = this._hoverNode === ni;
        const isSelected = this._selectedSheet === ni;
        const halfW = node.width / 2;
        const halfH = node.height / 2;
        const r = 8;

        // Shadow
        ctx.shadowColor = 'rgba(0,0,0,0.4)';
        ctx.shadowBlur = isHover ? 15 : 8;
        ctx.shadowOffsetY = 2;

        // Node rectangle
        ctx.fillStyle = isSelected ? this._lighten(node.color, 0.2) : node.color;
        ctx.beginPath();
        ctx.moveTo(node.x - halfW + r, node.y - halfH);
        ctx.lineTo(node.x + halfW - r, node.y - halfH);
        ctx.quadraticCurveTo(node.x + halfW, node.y - halfH, node.x + halfW, node.y - halfH + r);
        ctx.lineTo(node.x + halfW, node.y + halfH - r);
        ctx.quadraticCurveTo(node.x + halfW, node.y + halfH, node.x + halfW - r, node.y + halfH);
        ctx.lineTo(node.x - halfW + r, node.y + halfH);
        ctx.quadraticCurveTo(node.x - halfW, node.y + halfH, node.x - halfW, node.y + halfH - r);
        ctx.lineTo(node.x - halfW, node.y - halfH + r);
        ctx.quadraticCurveTo(node.x - halfW, node.y - halfH, node.x - halfW + r, node.y - halfH);
        ctx.closePath();
        ctx.fill();

        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        // Border
        if (isSelected) {
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 3;
          ctx.stroke();
        } else if (isHover) {
          ctx.strokeStyle = 'rgba(255,255,255,0.6)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Label
        ctx.fillStyle = this._isDark(node.color) ? '#fff' : '#1a1a2e';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(node.label, node.x, node.y - 6);

        // Row count
        ctx.fillStyle = this._isDark(node.color) ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.5)';
        ctx.font = '10px sans-serif';
        ctx.fillText(node.rowCount + ' rows, ' + node.colCount + ' cols', node.x, node.y + 10);
      }

      // Tooltip
      if (this._hoverLink !== null && this._links[this._hoverLink]) {
        const link = this._links[this._hoverLink];
        this._showTooltip(link.label, this._mouseX, this._mouseY);
      } else if (this._hoverNode !== null && this._nodes[this._hoverNode]) {
        const node = this._nodes[this._hoverNode];
        const info = node.label + ' (' + node.rowCount + ' rows)';
        this._showTooltip(info, this._mouseX, this._mouseY);
      } else {
        this._tooltip.style.display = 'none';
      }
    }

    // ─── Canvas Events ─────────────────────────────────────────────

    _setupCanvasEvents() {
      this._canvas.addEventListener('mousemove', (e) => {
        const rect = this._canvas.getBoundingClientRect();
        const scaleX = this._canvas.width / rect.width;
        const scaleY = this._canvas.height / rect.height;
        this._mouseX = (e.clientX - rect.left) * scaleX;
        this._mouseY = (e.clientY - rect.top) * scaleY;

        if (this._isDragging && this._dragNode) {
          this._dragNode.x = this._mouseX;
          this._dragNode.y = this._mouseY;
          this._dragNode.vx = 0;
          this._dragNode.vy = 0;
          return;
        }

        // Hit test nodes
        this._hoverNode = null;
        this._hoverLink = null;

        for (let i = this._nodes.length - 1; i >= 0; i--) {
          const n = this._nodes[i];
          if (Math.abs(this._mouseX - n.x) < n.width / 2 &&
              Math.abs(this._mouseY - n.y) < n.height / 2) {
            this._hoverNode = i;
            this._canvas.style.cursor = 'pointer';
            return;
          }
        }

        // Hit test links
        for (let i = 0; i < this._links.length; i++) {
          const link = this._links[i];
          const a = this._nodes[link.source];
          const b = this._nodes[link.target];
          if (!a || !b) continue;

          if (this._pointToLineDist(this._mouseX, this._mouseY, a.x, a.y, b.x, b.y) < 8) {
            this._hoverLink = i;
            this._canvas.style.cursor = 'help';
            return;
          }
        }

        this._canvas.style.cursor = 'default';
      });

      this._canvas.addEventListener('mousedown', (e) => {
        if (this._hoverNode !== null) {
          this._isDragging = true;
          this._dragNode = this._nodes[this._hoverNode];

          // Restart animation if stopped
          if (this._layoutIterations >= 300) {
            this._layoutIterations = 250;
            this._runForceLayout();
          }
        }
      });

      this._canvas.addEventListener('mouseup', () => {
        if (this._isDragging && this._hoverNode !== null) {
          // Click on node to show table if it was not a big drag
          this.renderTable(this._hoverNode);
        }
        this._isDragging = false;
        this._dragNode = null;
      });

      this._canvas.addEventListener('mouseleave', () => {
        this._isDragging = false;
        this._dragNode = null;
        this._hoverNode = null;
        this._hoverLink = null;
        this._tooltip.style.display = 'none';
      });
    }

    _pointToLineDist(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) return Math.sqrt((px - x1) ** 2 + (py - y1) ** 2);

      let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));

      const cx = x1 + t * dx;
      const cy = y1 + t * dy;
      return Math.sqrt((px - cx) ** 2 + (py - cy) ** 2);
    }

    // ─── UI Helpers ────────────────────────────────────────────────

    _renderFileList() {
      this._fileList.innerHTML = '';

      if (this._files.length === 0) {
        this._fileList.innerHTML = '<div class="excel-file-empty">No files loaded</div>';
        return;
      }

      for (let i = 0; i < this._files.length; i++) {
        const f = this._files[i];
        const item = document.createElement('div');
        item.className = 'excel-file-item';

        const info = document.createElement('div');
        info.className = 'excel-file-info';

        const name = document.createElement('span');
        name.className = 'excel-file-name';
        name.textContent = f.file.name;

        const meta = document.createElement('span');
        meta.className = 'excel-file-meta';
        meta.textContent = f.sheets.length + ' sheet' + (f.sheets.length !== 1 ? 's' : '') +
          ', ' + this._formatSize(f.file.size);

        info.appendChild(name);
        info.appendChild(meta);

        // Sheet badges
        const badges = document.createElement('div');
        badges.className = 'excel-sheet-badges';
        for (let si = 0; si < f.sheets.length; si++) {
          const globalIdx = this._getGlobalSheetIndex(i, si);
          const badge = document.createElement('span');
          badge.className = 'excel-sheet-badge';
          badge.style.background = SHEET_COLORS[globalIdx % SHEET_COLORS.length];
          badge.textContent = f.sheets[si].sheetName;
          badge.addEventListener('click', (e) => {
            e.stopPropagation();
            this.renderTable(globalIdx);
          });
          badges.appendChild(badge);
        }

        const removeBtn = document.createElement('button');
        removeBtn.className = 'excel-file-remove';
        removeBtn.textContent = '\u00d7';
        removeBtn.title = 'Remove file';
        removeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.removeFile(i);
        });

        item.appendChild(info);
        item.appendChild(badges);
        item.appendChild(removeBtn);
        this._fileList.appendChild(item);
      }
    }

    _getGlobalSheetIndex(fileIndex, localSheetIndex) {
      let idx = 0;
      for (let i = 0; i < fileIndex; i++) {
        idx += this._files[i].sheets.length;
      }
      return idx + localSheetIndex;
    }

    _renderInfoPanel() {
      if (!this._depGraph) {
        this._infoPanel.innerHTML = '';
        return;
      }

      const n = this._depGraph.nodes.length;
      const l = this._depGraph.links.length;

      let html = '<div class="excel-section-label">Analysis Results</div>';
      html += '<div class="excel-info-row"><span>Sheets:</span><strong>' + n + '</strong></div>';
      html += '<div class="excel-info-row"><span>Dependencies:</span><strong>' + l + '</strong></div>';

      if (l > 0) {
        html += '<div class="excel-dep-list">';
        for (const link of this._depGraph.links) {
          const a = this._depGraph.nodes[link.source];
          const b = this._depGraph.nodes[link.target];
          html += '<div class="excel-dep-item">' +
            '<span class="excel-sheet-badge mini" style="background:' + SHEET_COLORS[link.source % SHEET_COLORS.length] + '">' +
            this._escHtml(a.label) + '</span>' +
            ' <span class="excel-dep-arrow">&harr;</span> ' +
            '<span class="excel-sheet-badge mini" style="background:' + SHEET_COLORS[link.target % SHEET_COLORS.length] + '">' +
            this._escHtml(b.label) + '</span>' +
            '<div class="excel-dep-detail">' + this._escHtml(link.label) + '</div>' +
            '</div>';
        }
        html += '</div>';
      } else {
        html += '<div class="excel-no-deps">No dependencies found between sheets.</div>';
      }

      this._infoPanel.innerHTML = html;
    }

    _showTooltip(text, x, y) {
      this._tooltip.textContent = text;
      this._tooltip.style.display = 'block';

      const rect = this._canvas.getBoundingClientRect();
      const scaleX = rect.width / this._canvas.width;
      const scaleY = rect.height / this._canvas.height;

      this._tooltip.style.left = (x * scaleX + 12) + 'px';
      this._tooltip.style.top = (y * scaleY - 8) + 'px';
    }

    _showError(msg) {
      const el = document.createElement('div');
      el.className = 'excel-error-toast';
      el.textContent = msg;
      this._container.appendChild(el);
      setTimeout(() => {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 300);
      }, 4000);
    }

    _resizeCanvas() {
      if (!this._canvas) return;
      const container = this._canvas.parentElement;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      this._canvas.width = rect.width * dpr;
      this._canvas.height = rect.height * dpr;
      this._canvas.style.width = rect.width + 'px';
      this._canvas.style.height = rect.height + 'px';

      if (this._nodes.length > 0) {
        this._drawGraph();
      }
    }

    _clearCanvas() {
      if (!this._canvas) return;
      const ctx = this._canvas.getContext('2d');
      ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
      this._nodes = [];
      this._links = [];
      if (this._animFrame) {
        cancelAnimationFrame(this._animFrame);
        this._animFrame = null;
      }
    }

    _formatSize(bytes) {
      if (bytes < 1024) return bytes + ' B';
      if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
      return (bytes / 1048576).toFixed(1) + ' MB';
    }

    _escHtml(str) {
      const d = document.createElement('div');
      d.textContent = str;
      return d.innerHTML;
    }

    _hexToRgba(hex, alpha) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
    }

    _isDark(hex) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return (r * 0.299 + g * 0.587 + b * 0.114) < 160;
    }

    _lighten(hex, amount) {
      let r = parseInt(hex.slice(1, 3), 16);
      let g = parseInt(hex.slice(3, 5), 16);
      let b = parseInt(hex.slice(5, 7), 16);
      r = Math.min(255, Math.round(r + (255 - r) * amount));
      g = Math.min(255, Math.round(g + (255 - g) * amount));
      b = Math.min(255, Math.round(b + (255 - b) * amount));
      return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    }
  }

  // ─── Attach to namespace ───────────────────────────────────────

  window.ObsidianSteroids = window.ObsidianSteroids || {};
  window.ObsidianSteroids.ExcelView = ExcelView;

})();
