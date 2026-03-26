/**
 * ObsidianSteroids - Image Handler Module
 * Attach, resize, preview, and manage images on brain map nodes.
 */
(function () {
  'use strict';

  window.ObsidianSteroids = window.ObsidianSteroids || {};

  var MAX_FILE_SIZE = 2 * 1024 * 1024; // 2 MB
  var DEFAULT_MAX_WIDTH = 800;
  var DEFAULT_MAX_HEIGHT = 600;
  var SUPPORTED_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/svg+xml', 'image/webp'];

  class ImageHandler {
    constructor() {
      /** Map of nodeId -> { base64, mimeType, width, height, fileName } */
      this.images = {};
    }

    /**
     * Attach an image file to a node.
     * Reads the file via FileReader, auto-resizes if needed, and stores as base64.
     * Returns a Promise that resolves with the image data object.
     */
    attachImage(nodeId, file) {
      var self = this;

      return new Promise(function (resolve, reject) {
        if (!file) {
          return reject(new Error('No file provided.'));
        }

        // Validate file type
        if (SUPPORTED_TYPES.indexOf(file.type) === -1) {
          return reject(new Error(
            'Unsupported image type: ' + file.type +
            '. Supported formats: PNG, JPG, GIF, SVG, WebP.'
          ));
        }

        var needsResize = file.size > MAX_FILE_SIZE;

        var reader = new FileReader();
        reader.onerror = function () {
          reject(new Error('Failed to read file.'));
        };

        reader.onload = function (e) {
          var base64 = e.target.result;

          if (needsResize && file.type !== 'image/svg+xml') {
            // Resize the image to fit within limits
            self.resizeImage(base64, DEFAULT_MAX_WIDTH, DEFAULT_MAX_HEIGHT)
              .then(function (resized) {
                var imageData = {
                  base64: resized.base64,
                  mimeType: file.type,
                  width: resized.width,
                  height: resized.height,
                  fileName: file.name,
                  originalSize: file.size,
                  resized: true
                };
                self.images[nodeId] = imageData;
                resolve(imageData);
              })
              .catch(reject);
          } else {
            // Store directly (SVG or small enough)
            // Get dimensions for non-SVG images
            if (file.type !== 'image/svg+xml') {
              var img = new Image();
              img.onload = function () {
                var imageData = {
                  base64: base64,
                  mimeType: file.type,
                  width: img.naturalWidth,
                  height: img.naturalHeight,
                  fileName: file.name,
                  originalSize: file.size,
                  resized: false
                };
                self.images[nodeId] = imageData;
                resolve(imageData);
              };
              img.onerror = function () {
                reject(new Error('Failed to load image for dimension check.'));
              };
              img.src = base64;
            } else {
              var imageData = {
                base64: base64,
                mimeType: file.type,
                width: 0,
                height: 0,
                fileName: file.name,
                originalSize: file.size,
                resized: false
              };
              self.images[nodeId] = imageData;
              resolve(imageData);
            }
          }
        };

        reader.readAsDataURL(file);
      });
    }

    /**
     * Remove the image attached to a node.
     */
    removeImage(nodeId) {
      if (this.images[nodeId]) {
        delete this.images[nodeId];
        return true;
      }
      return false;
    }

    /**
     * Get image data for a node.
     * Returns the image object or null if no image is attached.
     */
    getImage(nodeId) {
      return this.images[nodeId] || null;
    }

    /**
     * Resize a base64 image using an offscreen canvas.
     * Returns a Promise resolving with { base64, width, height }.
     */
    resizeImage(base64, maxWidth, maxHeight) {
      maxWidth = maxWidth || DEFAULT_MAX_WIDTH;
      maxHeight = maxHeight || DEFAULT_MAX_HEIGHT;

      return new Promise(function (resolve, reject) {
        var img = new Image();

        img.onload = function () {
          var width = img.naturalWidth;
          var height = img.naturalHeight;

          // Calculate new dimensions while maintaining aspect ratio
          if (width > maxWidth || height > maxHeight) {
            var ratio = Math.min(maxWidth / width, maxHeight / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }

          var canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;

          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);

          var resizedBase64 = canvas.toDataURL('image/jpeg', 0.85);

          resolve({
            base64: resizedBase64,
            width: width,
            height: height
          });
        };

        img.onerror = function () {
          reject(new Error('Failed to load image for resizing.'));
        };

        img.src = base64;
      });
    }

    /**
     * Render an image upload UI (drop zone + preview) inside a container.
     * @param {HTMLElement} container - The DOM element to render into.
     * @param {string} nodeId - The node ID to associate the image with.
     */
    renderImageUpload(container, nodeId) {
      var self = this;
      container.innerHTML = '';
      container.classList.add('os-image-upload-container');

      var existing = this.getImage(nodeId);

      if (existing) {
        // Show preview with remove option
        this._renderPreview(container, nodeId, existing);
      } else {
        // Show drop zone
        this._renderDropZone(container, nodeId);
      }
    }

    // ---- Private Rendering Methods ----

    /**
     * Render image preview with remove button.
     */
    _renderPreview(container, nodeId, imageData) {
      var self = this;

      var previewWrap = document.createElement('div');
      previewWrap.className = 'os-image-preview-wrap';

      var img = document.createElement('img');
      img.className = 'os-image-preview-img';
      img.src = imageData.base64;
      img.alt = imageData.fileName || 'Attached image';
      previewWrap.appendChild(img);

      var info = document.createElement('div');
      info.className = 'os-image-preview-info';

      var fileName = document.createElement('span');
      fileName.className = 'os-image-preview-name';
      fileName.textContent = imageData.fileName || 'Image';
      info.appendChild(fileName);

      var dims = document.createElement('span');
      dims.className = 'os-image-preview-dims';
      if (imageData.width && imageData.height) {
        dims.textContent = imageData.width + ' x ' + imageData.height;
        if (imageData.resized) {
          dims.textContent += ' (resized)';
        }
      }
      info.appendChild(dims);

      previewWrap.appendChild(info);

      var removeBtn = document.createElement('button');
      removeBtn.className = 'os-image-remove-btn';
      removeBtn.textContent = 'Remove Image';
      removeBtn.addEventListener('click', function () {
        self.removeImage(nodeId);
        self.renderImageUpload(container, nodeId);
      });
      previewWrap.appendChild(removeBtn);

      container.appendChild(previewWrap);
    }

    /**
     * Render the drop zone for uploading.
     */
    _renderDropZone(container, nodeId) {
      var self = this;

      var dropZone = document.createElement('div');
      dropZone.className = 'os-image-dropzone';

      dropZone.innerHTML =
        '<div class="os-image-dropzone-icon">&#128247;</div>' +
        '<div class="os-image-dropzone-text">Drop an image here or click to upload</div>' +
        '<div class="os-image-dropzone-hint">PNG, JPG, GIF, SVG, WebP (max 2MB)</div>';

      // Hidden file input
      var fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = SUPPORTED_TYPES.join(',');
      fileInput.className = 'os-image-file-input';
      fileInput.style.display = 'none';
      dropZone.appendChild(fileInput);

      // Click to trigger file input
      dropZone.addEventListener('click', function () {
        fileInput.click();
      });

      // File input change
      fileInput.addEventListener('change', function (e) {
        if (e.target.files && e.target.files[0]) {
          self._handleFile(container, nodeId, e.target.files[0]);
        }
      });

      // Drag and drop handlers
      dropZone.addEventListener('dragover', function (e) {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.add('os-image-dropzone--dragover');
      });

      dropZone.addEventListener('dragleave', function (e) {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.remove('os-image-dropzone--dragover');
      });

      dropZone.addEventListener('drop', function (e) {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.remove('os-image-dropzone--dragover');

        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
          self._handleFile(container, nodeId, e.dataTransfer.files[0]);
        }
      });

      container.appendChild(dropZone);
    }

    /**
     * Handle a selected or dropped file: validate, warn, attach.
     */
    _handleFile(container, nodeId, file) {
      var self = this;

      // Type check
      if (SUPPORTED_TYPES.indexOf(file.type) === -1) {
        this._showError(container,
          'Unsupported format. Please use PNG, JPG, GIF, SVG, or WebP.');
        return;
      }

      // Size warning
      if (file.size > MAX_FILE_SIZE) {
        this._showWarning(container,
          'Image exceeds 2MB (' + (file.size / (1024 * 1024)).toFixed(1) +
          'MB). It will be auto-resized.');
      }

      // Show loading state
      this._showLoading(container);

      this.attachImage(nodeId, file)
        .then(function (imageData) {
          self.renderImageUpload(container, nodeId);
        })
        .catch(function (err) {
          self._showError(container, err.message);
          // Re-render the drop zone after a moment
          setTimeout(function () {
            self.renderImageUpload(container, nodeId);
          }, 3000);
        });
    }

    /**
     * Show a loading indicator in the container.
     */
    _showLoading(container) {
      var loading = container.querySelector('.os-image-dropzone');
      if (loading) {
        loading.innerHTML =
          '<div class="os-image-dropzone-icon os-image-spinner">&#8987;</div>' +
          '<div class="os-image-dropzone-text">Processing image...</div>';
      }
    }

    /**
     * Show a warning message.
     */
    _showWarning(container, message) {
      var warn = document.createElement('div');
      warn.className = 'os-image-warning';
      warn.textContent = message;
      container.insertBefore(warn, container.firstChild);
      setTimeout(function () {
        if (warn.parentNode) warn.remove();
      }, 4000);
    }

    /**
     * Show an error message.
     */
    _showError(container, message) {
      var err = document.createElement('div');
      err.className = 'os-image-error';
      err.textContent = message;
      container.insertBefore(err, container.firstChild);
      setTimeout(function () {
        if (err.parentNode) err.remove();
      }, 4000);
    }
  }

  window.ObsidianSteroids.ImageHandler = ImageHandler;
})();
