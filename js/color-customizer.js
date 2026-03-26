/**
 * ObsidianSteroids - Color Customizer Module
 * Theme presets and per-property color customization via CSS custom properties.
 */
(function () {
  'use strict';

  window.ObsidianSteroids = window.ObsidianSteroids || {};

  var STORAGE_KEY = 'obsidiansteroids-colors';

  /**
   * All customizable CSS properties grouped by category.
   */
  var COLOR_PROPERTIES = [
    {
      group: 'Background',
      props: [
        { key: '--os-bg-canvas', label: 'Canvas' },
        { key: '--os-bg-sidebar', label: 'Sidebar' },
        { key: '--os-bg-header', label: 'Header / Toolbar' }
      ]
    },
    {
      group: 'Nodes',
      props: [
        { key: '--os-node-fill', label: 'Default Fill' },
        { key: '--os-node-border', label: 'Default Border' },
        { key: '--os-node-text', label: 'Text Color' }
      ]
    },
    {
      group: 'Connections',
      props: [
        { key: '--os-connection-color', label: 'Line Color' },
        { key: '--os-connection-hover', label: 'Hover Color' }
      ]
    },
    {
      group: 'Accent',
      props: [
        { key: '--os-accent-primary', label: 'Primary Accent' },
        { key: '--os-accent-secondary', label: 'Secondary Accent' },
        { key: '--os-accent-danger', label: 'Danger / Delete' }
      ]
    },
    {
      group: 'Canvas Details',
      props: [
        { key: '--os-grid-dot', label: 'Grid Dot' },
        { key: '--os-minimap-bg', label: 'Minimap Background' },
        { key: '--os-minimap-node', label: 'Minimap Nodes' },
        { key: '--os-minimap-viewport', label: 'Minimap Viewport' }
      ]
    }
  ];

  /**
   * Preset theme definitions.
   */
  var THEMES = {
    Obsidian: {
      '--os-bg-canvas': '#1a1a2e',
      '--os-bg-sidebar': '#16162a',
      '--os-bg-header': '#12122244',
      '--os-node-fill': '#2a2a40',
      '--os-node-border': '#4a4a6a',
      '--os-node-text': '#d4d4d8',
      '--os-connection-color': '#4a4a6a',
      '--os-connection-hover': '#7c8aff',
      '--os-accent-primary': '#7c8aff',
      '--os-accent-secondary': '#a78bfa',
      '--os-accent-danger': '#ef4444',
      '--os-grid-dot': '#2a2a4a',
      '--os-minimap-bg': '#12122a',
      '--os-minimap-node': '#7c8aff',
      '--os-minimap-viewport': 'rgba(124,138,255,0.25)'
    },
    Midnight: {
      '--os-bg-canvas': '#0d1b2a',
      '--os-bg-sidebar': '#0a1628',
      '--os-bg-header': '#081220',
      '--os-node-fill': '#1b2838',
      '--os-node-border': '#2e4a6e',
      '--os-node-text': '#c8d6e5',
      '--os-connection-color': '#2e4a6e',
      '--os-connection-hover': '#4e9af5',
      '--os-accent-primary': '#4e9af5',
      '--os-accent-secondary': '#7bb3ff',
      '--os-accent-danger': '#e74c3c',
      '--os-grid-dot': '#162540',
      '--os-minimap-bg': '#081220',
      '--os-minimap-node': '#4e9af5',
      '--os-minimap-viewport': 'rgba(78,154,245,0.25)'
    },
    Forest: {
      '--os-bg-canvas': '#0f1f15',
      '--os-bg-sidebar': '#0b1a11',
      '--os-bg-header': '#08150d',
      '--os-node-fill': '#1a3025',
      '--os-node-border': '#2d6b48',
      '--os-node-text': '#c3ddd0',
      '--os-connection-color': '#2d6b48',
      '--os-connection-hover': '#4ade80',
      '--os-accent-primary': '#4ade80',
      '--os-accent-secondary': '#86efac',
      '--os-accent-danger': '#ef4444',
      '--os-grid-dot': '#1a3020',
      '--os-minimap-bg': '#08150d',
      '--os-minimap-node': '#4ade80',
      '--os-minimap-viewport': 'rgba(74,222,128,0.25)'
    },
    Crimson: {
      '--os-bg-canvas': '#1f0f0f',
      '--os-bg-sidebar': '#1a0b0b',
      '--os-bg-header': '#150808',
      '--os-node-fill': '#301a1a',
      '--os-node-border': '#6b2d2d',
      '--os-node-text': '#ddc3c3',
      '--os-connection-color': '#6b2d2d',
      '--os-connection-hover': '#f87171',
      '--os-accent-primary': '#f87171',
      '--os-accent-secondary': '#fca5a5',
      '--os-accent-danger': '#dc2626',
      '--os-grid-dot': '#301a1a',
      '--os-minimap-bg': '#150808',
      '--os-minimap-node': '#f87171',
      '--os-minimap-viewport': 'rgba(248,113,113,0.25)'
    },
    Ocean: {
      '--os-bg-canvas': '#0f1f1f',
      '--os-bg-sidebar': '#0b1a1a',
      '--os-bg-header': '#081515',
      '--os-node-fill': '#1a3030',
      '--os-node-border': '#2d6b6b',
      '--os-node-text': '#c3dddd',
      '--os-connection-color': '#2d6b6b',
      '--os-connection-hover': '#2dd4bf',
      '--os-accent-primary': '#2dd4bf',
      '--os-accent-secondary': '#5eead4',
      '--os-accent-danger': '#ef4444',
      '--os-grid-dot': '#1a3030',
      '--os-minimap-bg': '#081515',
      '--os-minimap-node': '#2dd4bf',
      '--os-minimap-viewport': 'rgba(45,212,191,0.25)'
    }
  };

  class ColorCustomizer {
    constructor() {
      this.currentTheme = 'Obsidian';
      this.colors = {};
      this.panelContainer = null;
      this._onChangeCallbacks = [];
    }

    /**
     * Initialize the customizer and load saved settings.
     */
    init() {
      this.loadColors();
      this._applyToDOM();
    }

    /**
     * Apply a preset theme by name.
     */
    applyTheme(themeName) {
      if (!THEMES[themeName]) return;
      this.currentTheme = themeName;
      this.colors = Object.assign({}, THEMES[themeName]);
      this._applyToDOM();
      this.saveColors();
      this._notifyChange();
      if (this.panelContainer) this._renderPanel();
    }

    /**
     * Set a specific color property value.
     */
    setColor(property, value) {
      this.colors[property] = value;
      this.currentTheme = 'Custom';
      document.documentElement.style.setProperty(property, value);
      this.saveColors();
      this._notifyChange();
    }

    /**
     * Get all current color settings.
     */
    getColors() {
      return Object.assign({}, this.colors);
    }

    /**
     * Save current colors to localStorage.
     */
    saveColors() {
      try {
        var data = {
          theme: this.currentTheme,
          colors: this.colors
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch (e) {
        // Storage might be unavailable
      }
    }

    /**
     * Load colors from localStorage, fall back to Obsidian default.
     */
    loadColors() {
      try {
        var raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          var data = JSON.parse(raw);
          this.currentTheme = data.theme || 'Obsidian';
          this.colors = data.colors || Object.assign({}, THEMES.Obsidian);
        } else {
          this.currentTheme = 'Obsidian';
          this.colors = Object.assign({}, THEMES.Obsidian);
        }
      } catch (e) {
        this.currentTheme = 'Obsidian';
        this.colors = Object.assign({}, THEMES.Obsidian);
      }
    }

    /**
     * Render the color customization panel into a container element.
     */
    renderPanel(container) {
      this.panelContainer = container;
      this._renderPanel();
    }

    /**
     * Register a callback for when colors change.
     */
    onChange(callback) {
      if (typeof callback === 'function') {
        this._onChangeCallbacks.push(callback);
      }
    }

    // ---- Private Methods ----

    /**
     * Apply all current colors as CSS custom properties on :root.
     */
    _applyToDOM() {
      var root = document.documentElement;
      var keys = Object.keys(this.colors);
      for (var i = 0; i < keys.length; i++) {
        root.style.setProperty(keys[i], this.colors[keys[i]]);
      }
    }

    /**
     * Notify all registered change callbacks.
     */
    _notifyChange() {
      for (var i = 0; i < this._onChangeCallbacks.length; i++) {
        try {
          this._onChangeCallbacks[i](this.getColors(), this.currentTheme);
        } catch (e) {
          // Ignore callback errors
        }
      }
    }

    /**
     * Render or re-render the customization panel.
     */
    _renderPanel() {
      var container = this.panelContainer;
      if (!container) return;

      container.innerHTML = '';
      container.classList.add('os-customizer-panel');

      var self = this;

      // Panel title
      var title = document.createElement('div');
      title.className = 'os-customizer-title';
      title.textContent = 'Color Customizer';
      container.appendChild(title);

      // Theme presets
      var presetsWrap = document.createElement('div');
      presetsWrap.className = 'os-customizer-presets';

      var presetsLabel = document.createElement('div');
      presetsLabel.className = 'os-customizer-group-label';
      presetsLabel.textContent = 'Themes';
      presetsWrap.appendChild(presetsLabel);

      var presetsGrid = document.createElement('div');
      presetsGrid.className = 'os-customizer-presets-grid';

      var themeNames = Object.keys(THEMES);
      for (var t = 0; t < themeNames.length; t++) {
        (function (name) {
          var theme = THEMES[name];
          var btn = document.createElement('button');
          btn.className = 'os-customizer-preset-btn' +
            (self.currentTheme === name ? ' os-customizer-preset-btn--active' : '');
          btn.title = name;

          // Swatch preview showing the main colors
          btn.innerHTML =
            '<div class="os-customizer-preset-swatch">' +
            '  <span style="background:' + theme['--os-bg-canvas'] + '"></span>' +
            '  <span style="background:' + theme['--os-accent-primary'] + '"></span>' +
            '  <span style="background:' + theme['--os-node-fill'] + '"></span>' +
            '</div>' +
            '<span class="os-customizer-preset-name">' + name + '</span>';

          btn.addEventListener('click', function () {
            self.applyTheme(name);
          });
          presetsGrid.appendChild(btn);
        })(themeNames[t]);
      }

      presetsWrap.appendChild(presetsGrid);
      container.appendChild(presetsWrap);

      // Current theme label
      var current = document.createElement('div');
      current.className = 'os-customizer-current-theme';
      current.textContent = 'Active: ' + this.currentTheme;
      container.appendChild(current);

      // Color property groups
      for (var g = 0; g < COLOR_PROPERTIES.length; g++) {
        var group = COLOR_PROPERTIES[g];
        var groupEl = document.createElement('div');
        groupEl.className = 'os-customizer-group';

        var groupLabel = document.createElement('div');
        groupLabel.className = 'os-customizer-group-label';
        groupLabel.textContent = group.group;
        groupEl.appendChild(groupLabel);

        for (var p = 0; p < group.props.length; p++) {
          (function (prop) {
            var row = document.createElement('div');
            row.className = 'os-customizer-color-row';

            var label = document.createElement('label');
            label.className = 'os-customizer-color-label';
            label.textContent = prop.label;

            var inputWrap = document.createElement('div');
            inputWrap.className = 'os-customizer-color-input-wrap';

            var colorInput = document.createElement('input');
            colorInput.type = 'color';
            colorInput.className = 'os-customizer-color-input';
            colorInput.value = self._toHex(self.colors[prop.key] || '#000000');

            var hexDisplay = document.createElement('span');
            hexDisplay.className = 'os-customizer-color-hex';
            hexDisplay.textContent = self.colors[prop.key] || '#000000';

            colorInput.addEventListener('input', function (e) {
              var val = e.target.value;
              hexDisplay.textContent = val;
              self.setColor(prop.key, val);
              // Update active theme indicator
              var currentEl = container.querySelector('.os-customizer-current-theme');
              if (currentEl) currentEl.textContent = 'Active: Custom';
              // Remove active class from preset buttons
              var btns = container.querySelectorAll('.os-customizer-preset-btn--active');
              for (var b = 0; b < btns.length; b++) {
                btns[b].classList.remove('os-customizer-preset-btn--active');
              }
            });

            inputWrap.appendChild(colorInput);
            inputWrap.appendChild(hexDisplay);

            row.appendChild(label);
            row.appendChild(inputWrap);
            groupEl.appendChild(row);
          })(group.props[p]);
        }

        container.appendChild(groupEl);
      }

      // Reset button
      var resetBtn = document.createElement('button');
      resetBtn.className = 'os-customizer-reset-btn';
      resetBtn.textContent = 'Reset to Obsidian';
      resetBtn.addEventListener('click', function () {
        self.applyTheme('Obsidian');
      });
      container.appendChild(resetBtn);
    }

    /**
     * Convert a color string to hex format for color inputs.
     * Handles hex, rgb, rgba formats.
     */
    _toHex(color) {
      if (!color) return '#000000';
      // Already hex
      if (color.charAt(0) === '#') {
        // Ensure 7-char hex
        if (color.length === 4) {
          return '#' + color[1] + color[1] + color[2] + color[2] + color[3] + color[3];
        }
        return color.substring(0, 7);
      }
      // Try to parse rgb/rgba
      var match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (match) {
        var r = parseInt(match[1]).toString(16).padStart(2, '0');
        var g = parseInt(match[2]).toString(16).padStart(2, '0');
        var b = parseInt(match[3]).toString(16).padStart(2, '0');
        return '#' + r + g + b;
      }
      return '#000000';
    }
  }

  window.ObsidianSteroids.ColorCustomizer = ColorCustomizer;
})();
