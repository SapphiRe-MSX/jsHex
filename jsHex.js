var jsHex = (function () {

    /**
     * Creates an independent hexadecimal viewer instance.
     *
     * Initializes the viewport, optional search and Go to controls,
     * keyboard navigation and automatic geometry adjustment.
     *
     * @param {HTMLElement|string|jQuery} container - Viewer container.
     * @param {Uint8Array} data - Binary data to display.
     * @param {Object} [options] - Viewer configuration.
     * @param {boolean} [options.allowASCII=true] - Enable ASCII display and search.
     * @param {boolean} [options.allowGoTo=true] - Enable Go to controls.
     * @param {boolean} [options.allowSearch=true] - Enable search controls.
     * @param {boolean} [options.allowHorizontalResize=true] - Enable manual horizontal resizing.
     * @param {boolean} [options.allowVerticalResize=true] - Enable manual vertical resizing.
     * @param {number} [options.bytesPerLine=16] - Initial number of bytes per line.
     * @param {number} [options.visibleLines=8] - Initial number of visible lines.
     * @param {number} [options.maxBytesPerLine=Infinity] - Maximum number of bytes per line.
     * @param {number} [options.maxVisibleLines=Infinity] - Maximum number of visible lines.
     * @param {number} [options.firstVisibleOffset=0] - Initial viewport offset.
     * @param {Function} [options.onViewportChange] - Viewport change callback.
     * @returns {Object} Viewer instance with navigation, geometry,
     *     refresh and cleanup methods.
     */
    function create(container, data, options) {

        var $container = $(container);

        options = options || {};

        // Instance configuration: enabled features, geometry limits
        // and optional viewport change callback.
        var config = {
            allowASCII: options.allowASCII !== false,
            allowGoTo: options.allowGoTo !== false,
            allowSearch: options.allowSearch !== false,
            allowHorizontalResize: options.allowHorizontalResize !== false,
            allowVerticalResize: options.allowVerticalResize !== false,
            maxBytesPerLine: Number.isInteger(options.maxBytesPerLine) &&
                options.maxBytesPerLine > 0
                    ? options.maxBytesPerLine : Infinity,
            maxVisibleLines: Number.isInteger(options.maxVisibleLines) &&
                options.maxVisibleLines > 0
                    ? options.maxVisibleLines : Infinity,
            onViewportChange: typeof options.onViewportChange === 'function'
                ? options.onViewportChange : null
        };

        // Mutable viewport state. The data buffer is held by reference.
        // Initial dimensions are constrained by the configured limits.
        var state = {
            data: data,
            bytesPerLine: Math.min(
                Number.isInteger(options.bytesPerLine) &&
                options.bytesPerLine > 0
                    ? options.bytesPerLine : 16,
                config.maxBytesPerLine
            ),
            visibleLines: Math.min(
                Number.isInteger(options.visibleLines) &&
                options.visibleLines > 0
                    ? options.visibleLines : 8,
                config.maxVisibleLines
            ),
            firstVisibleOffset: Number.isInteger(options.firstVisibleOffset)
                ? options.firstVisibleOffset : 0
        };

        // Normalize the initial offset using the initial viewport geometry.
        state.firstVisibleOffset = state.data.length > 0
            ? normalizeFirstVisibleOffset(state.firstVisibleOffset)
            : 0;

        var lastViewport = null;

        // Current search pattern, matches and selected match index.
        var search = {
            pattern: [],
            matches: [],
            currentIndex: -1
        };

        /***********/
        /* HELPERS */
        /***********/

        /**
         * Converts a number to an uppercase hexadecimal string.
         *
         * @param {number} value - Value to convert.
         * @param {number} digits - Minimum number of hexadecimal digits.
         * @returns {string} Zero-padded hexadecimal representation.
         */
        function toHex(value, digits) {
            var hex = value.toString(16).toUpperCase();

            while (hex.length < digits) {
                hex = '0' + hex;
            }

            return hex;
        }

        /**
         * Converts a byte to its printable ASCII representation.
         *
         * @param {number} value - Byte value (0-255).
         * @returns {string} Printable ASCII character, or '.' otherwise.
         */
        function toAscii(value) {
            if (value >= 32 && value <= 126) {
                return String.fromCharCode(value);
            }

            return '.';
        }

        /**
         * Escapes HTML-sensitive characters in a string.
         *
         * @param {string} text - Text to escape.
         * @returns {string} HTML-safe text.
         */
        function escapeHtml(text) {
            return text
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
        }

        /************/
        /* GEOMETRY */
        /************/

        // Geometry changes preserve the current top-left offset whenever
        // possible. Empty rows at the bottom are allowed and are corrected
        // naturally by subsequent navigation.

        /**
         * Clamps the first visible offset to the valid buffer boundaries.
         *
         * Allows negative offsets to preserve horizontal alignment,
         * but prevents a completely empty row before the buffer.
         *
         * @param {number} value - Requested first visible offset.
         * @returns {number} Normalized offset.
         */
        function normalizeFirstVisibleOffset(value) {
            var minOffset = -state.bytesPerLine + 1;
            if (value < minOffset) { value = minOffset; }
            if (value >= state.data.length) {
                value = state.data.length - 1;
            }
            return value;
        }

        /**
         * Checks whether the current viewport fits within its container.
         *
         * @returns {boolean|null} True if it fits, false if it overflows,
         *     or null if the viewport cannot be measured.
         */
        function bytesPerLineFits() {
            var root = $container.find('.jshex')[0];
            if (!root || root.clientWidth === 0) { return null; }

            var viewport = root.querySelector('.jshex-viewport');
            if (!viewport) { return null; }

            var style = window.getComputedStyle(root);
            var availableWidth = root.clientWidth
                - parseFloat(style.paddingLeft)
                - parseFloat(style.paddingRight);

            return viewport.scrollWidth <= availableWidth;
        }

        /**
         * Reduces the number of bytes per line until the viewport fits.
         *
         * Preserves the current viewport position whenever possible
         * and re-renders after each geometry adjustment.
         */
        function fitBytesPerLine() {
            if (bytesPerLineFits() === null) { return; }

            while (state.bytesPerLine > 1 &&
                   bytesPerLineFits() === false) {
                state.bytesPerLine--;
                state.firstVisibleOffset =
                    normalizeFirstVisibleOffset(state.firstVisibleOffset);
                render();
            }

            notifyViewportChange();
        }

        /**
         * Changes the number of bytes displayed per line.
         *
         * Rejects invalid values and values exceeding the configured limit.
         * Restores the previous geometry if the requested width exceeds
         * the available space.
         * Notifies only effective viewport changes.
         *
         * @param {number} value - Requested number of bytes per line.
         */
        function setBytesPerLine(value) {
            value = parseInt(value, 10);

            if (!Number.isInteger(value) ||
                value < 1 ||
                value > config.maxBytesPerLine ||
                value === state.bytesPerLine) {
                return;
            }

            var previousValue = state.bytesPerLine;
            var previousOffset = state.firstVisibleOffset;

            state.bytesPerLine = value;
            state.firstVisibleOffset = normalizeFirstVisibleOffset(state.firstVisibleOffset);

            render();

            if (value > previousValue &&
                bytesPerLineFits() === false) {
                state.bytesPerLine = previousValue;
                state.firstVisibleOffset = previousOffset;
                render();
            }

            notifyViewportChange();
        }

        /**
         * Changes the number of visible viewport lines.
         *
         * Rejects invalid values and values exceeding the configured limit.
         * Re-renders the viewport and notifies effective changes.
         *
         * @param {number} value - Requested number of visible lines.
         */
        function setVisibleLines(value) {
            value = parseInt(value, 10);

            if (!Number.isInteger(value) ||
                value < 1 ||
                value > config.maxVisibleLines ||
                value === state.visibleLines) {
                return;
            }

            state.visibleLines = value;
            render();
            notifyViewportChange();
        }

        /*************************/
        /* SET VIEWPORT POSITION */
        /*************************/

        /**
         * Sets the offset of the first visible byte position.
         *
         * Updates the viewport and notifies only if the offset has changed.
         * Negative offsets are allowed for horizontal alignment.
         * The caller is responsible for providing a valid offset.
         *
         * @param {number} value - New first visible offset.
         */
        function setFirstVisibleOffset(value) {
            if (value === state.firstVisibleOffset) { return; }
            state.firstVisibleOffset = value;
            render();
            notifyViewportChange();
        }

        /**************/
        /* NAVIGATION */
        /**************/

        // firstVisibleOffset may be negative so byte 0 can appear in any
        // column of the first visible row. However, a complete empty row
        // before the buffer is never allowed.


        /**
         * Calculates the earliest viewport position preserving alignment.
         *
         * Allows negative offsets so the first buffer byte can appear
         * in any column without introducing a completely empty row.
         *
         * @returns {number} Minimum offset with the current alignment.
         */
        function firstOffsetWithSameAlignment() {
            var alignment =
                ((state.firstVisibleOffset % state.bytesPerLine)
                + state.bytesPerLine)
                % state.bytesPerLine;

            return alignment === 0
                ? 0
                : alignment - state.bytesPerLine;
        }

        /**
         * Calculates the latest viewport position preserving alignment.
         *
         * Positions the row containing the last buffer byte at the
         * bottom of the viewport whenever possible.
         *
         * @returns {number} Maximum offset with the current alignment.
         */
        function lastOffsetWithSameAlignment() {
            var bpl = state.bytesPerLine;
            var lines = state.visibleLines;
            var alignment =
                ((state.firstVisibleOffset % bpl) + bpl) % bpl;

            // Row containing the last buffer byte
            var lastLine =
                alignment +
                Math.floor((state.data.length - 1 - alignment) / bpl) * bpl;

            // Position that row at the bottom of the viewport
            var max = lastLine - (lines - 1) * bpl;

            // Never move before the earliest valid row
            var min = alignment === 0 ? 0 : alignment - bpl;

            return Math.max(min, max);
        }

        /**
         * Moves the viewport one byte to the left.
         *
         * Stops before an entire empty row would appear.
         */
        function moveLeft() {
            var value = state.firstVisibleOffset - 1;
            var min = -state.bytesPerLine + 1;
            if (value < min) { value = min; }
            setFirstVisibleOffset(value);
        }

        /**
         * Moves the viewport one byte to the right.
         *
         * Stops at the last byte of the buffer.
         */
        function moveRight() {
            var value = state.firstVisibleOffset + 1;
            if (value >= state.data.length) {
                value = state.data.length - 1;
            }
            setFirstVisibleOffset(value);
        }

        /**
         * Moves the viewport one line up.
         *
         * Preserves the current horizontal alignment and clamps
         * the position to the earliest valid row.
         */
        function lineUp() {
            var value = state.firstVisibleOffset - state.bytesPerLine;
            var min = firstOffsetWithSameAlignment();
            if (value < min) { value = min; }
            setFirstVisibleOffset(value);
        }

        /**
         * Moves the viewport one line down.
         *
         * Preserves the current horizontal alignment and stops
         * when the last buffer row reaches the viewport bottom.
         */
        function lineDown() {
            var current = state.firstVisibleOffset;

            var value = current + state.bytesPerLine;
            var max = lastOffsetWithSameAlignment();
            if (value > max) { value = max; }
            if (value <= current) { return; }
            setFirstVisibleOffset(value);
        }

        /**
         * Moves the viewport up by one full page.
         *
         * A page corresponds to the current number of visible lines.
         * Preserves horizontal alignment and respects buffer boundaries.
         */
        function pageUp() {
            var value = state.firstVisibleOffset - state.bytesPerLine * state.visibleLines;
            var min = firstOffsetWithSameAlignment();
            if (value < min) { value = min; }
            setFirstVisibleOffset(value);
        }

        /**
         * Moves the viewport down by one full page.
         *
         * A page corresponds to the current number of visible lines.
         * Preserves horizontal alignment and respects buffer boundaries.
         */
        function pageDown() {
            var current = state.firstVisibleOffset;

            var value = current + state.bytesPerLine * state.visibleLines;
            var max = lastOffsetWithSameAlignment();
            if (value > max) { value = max; }
            if (value <= current) { return; }
            setFirstVisibleOffset(value);
        }

        /**
         * Navigates to a hexadecimal offset entered by the user.
         *
         * Rejects invalid or out-of-range offsets and places the
         * requested byte at the first position of the viewport.
         *
         * @returns {boolean} True if the offset is valid.
         */
        function goToOffset() {
            var text = $goToInput.val().trim();

            if (!/^[0-9a-fA-F]+$/.test(text)) {
                return false;
            }

            var offset = parseInt(text, 16);

            if (!Number.isSafeInteger(offset) ||
                offset >= state.data.length) {
                return false;
            }

            setFirstVisibleOffset(offset);
            return true;
        }

        /**********/
        /* SEARCH */
        /**********/

        /**
         * Parses a hexadecimal search string into an array of bytes.
         *
         * Ignores whitespace and accepts uppercase and lowercase digits.
         * Rejects invalid characters and incomplete byte pairs.
         *
         * @param {string} text - Hexadecimal search string.
         * @returns {number[]|null} Parsed bytes, or null if invalid or empty.
         */
        function parseHexPattern(text) {
            var compact = text.replace(/\s/g, '');

            if (compact.length === 0 ||
                compact.length % 2 !== 0 ||
                !/^[0-9a-fA-F]+$/.test(compact)) {
                return null;
            }

            var bytes = [];

            for (var i = 0; i < compact.length; i += 2) {
                bytes.push(parseInt(compact.substr(i, 2), 16));
            }

            return bytes;
        }

        /**
         * Converts an ASCII search string into an array of bytes.
         *
         * Rejects characters outside the 7-bit ASCII range.
         *
         * @param {string} text - ASCII search string.
         * @returns {number[]|null} Parsed bytes, or null if invalid or empty.
         */
        function parseAsciiPattern(text) {
            if (text.length === 0) {
                return null;
            }

            var bytes = [];

            for (var i = 0; i < text.length; i++) {
                var value = text.charCodeAt(i);

                if (value > 127) {
                    return null;
                }

                bytes.push(value);
            }

            return bytes;
        }

        /**
         * Finds all occurrences of a byte pattern in the data buffer.
         *
         * Includes overlapping matches and returns their starting offsets
         * in ascending order.
         *
         * @param {number[]} pattern - Byte sequence to search for.
         * @returns {number[]} Starting offsets of all matches.
         */
        function findMatches(pattern) {
            var matches = [];
            var data = state.data;

            if (!pattern || pattern.length === 0) { return matches; }

            for (var offset = 0;
                 offset <= data.length - pattern.length;
                 offset++) {

                var found = true;

                for (var i = 0; i < pattern.length; i++) {
                    if (data[offset + i] !== pattern[i]) {
                        found = false;
                        break;
                    }
                }

                if (found) { matches.push(offset); }
            }

            return matches;
        }

        /**
         * Sets the active search pattern and recalculates all matches.
         *
         * Selects the first match when available and updates the viewport
         * to display the selected match.
         *
         * @param {number[]} pattern - New byte pattern.
         */
        function setSearchPattern(pattern) {
            search.pattern = pattern ? pattern.slice() : [];
            search.matches = findMatches(search.pattern);
            search.currentIndex = search.matches.length > 0 ? 0 : -1;
            ensureMatchVisible();
        }

        /**
         * Returns the starting offset of the selected search match.
         *
         * @returns {number} Match offset, or -1 if none is selected.
         */
        function getCurrentMatch() {
            if (search.currentIndex < 0) {
                return -1;
            }
            return search.matches[search.currentIndex];
        }

        /**
         * Selects the next search match, wrapping around if necessary.
         *
         * Updates the viewport to display the selected match.
         *
         * @returns {number} Selected match offset, or -1 if no matches exist.
         */
        function nextMatch() {
            if (search.matches.length === 0) {
                return -1;
            }
            search.currentIndex = (search.currentIndex + 1) % search.matches.length;
            ensureMatchVisible();
            return getCurrentMatch();
        }

        /**
         * Selects the previous search match, wrapping around if necessary.
         *
         * Updates the viewport to display the selected match.
         *
         * @returns {number} Selected match offset, or -1 if no matches exist.
         */
        function previousMatch() {
            if (search.matches.length === 0) {
                return -1;
            }

            search.currentIndex =
                (search.currentIndex - 1 + search.matches.length)
                % search.matches.length;

            ensureMatchVisible();
            return getCurrentMatch();
        }

        /**
         * Returns information about the current search results.
         *
         * @returns {{current: number, total: number, offset: number}}
         *     Current match number (1-based), total matches and selected
         *     match offset (-1 if no match is selected).
         */
        function getSearchInfo() {
            return {
                current: search.currentIndex + 1,
                total: search.matches.length,
                offset: getCurrentMatch()
            };
        }

        /**
         * Checks whether a complete search match is inside the viewport.
         *
         * A match is visible only if all its bytes fit within the
         * current viewport boundaries.
         *
         * @param {number} offset - Starting offset of the match.
         * @param {number} length - Length of the match in bytes.
         * @returns {boolean} True if the entire match is visible.
         */
        function isMatchVisible(offset, length) {
            var first = state.firstVisibleOffset;
            var last = first + state.bytesPerLine * state.visibleLines - 1;

            return offset >= first && offset + length - 1 <= last;
        }

        /**
         * Ensures that the selected search match is visible.
         *
         * Preserves the current viewport position if the match is already
         * visible. Otherwise, scrolls to the matching row while preserving
         * horizontal alignment. Always refreshes the viewport.
         */
        function ensureMatchVisible() {
            var offset = getCurrentMatch();

            if (offset < 0) {
                render();
                return;
            }

            var length = search.pattern.length;

            if (isMatchVisible(offset, length)) {
                render();
                return;
            }

            var bpl = state.bytesPerLine;
            var first = state.firstVisibleOffset;
            var alignment = ((first % bpl) + bpl) % bpl;
            var lineStart = offset - (((offset - alignment) % bpl + bpl) % bpl);
            setFirstVisibleOffset(lineStart);
        }

        /**
         * Updates the search using the current input and search mode.
         *
         * Parses the input as hexadecimal or ASCII, recalculates matches
         * and updates the search result counter.
         */
        function updateSearch() {
            var text = $searchInput.val();
            var mode = $searchMode.val();

            var pattern = mode === 'hex'
                ? parseHexPattern(text)
                : parseAsciiPattern(text);

            setSearchPattern(pattern || []);
            updateSearchCount();
        }

        /**
         * Updates the search result indicator.
         *
         * Displays the selected match number, total matches and
         * hexadecimal offset of the selected match, when available.
         */
        function updateSearchCount() {
            var info = getSearchInfo();
            var countText = info.current + '/' + info.total;

            if (info.offset >= 0) {
                countText += ' - ' + toHex(info.offset, 8);
            }

            $searchCount.text(countText);
        }

        /**
         * Updates the search input placeholder.
         *
         * Displays the expected input format according to the
         * currently selected search mode.
         */
        function updateSearchPlaceholder() {
            $searchInput.attr('placeholder',
                $searchMode.val() === 'ascii'
                    ? 'ASCII Search...' : 'Hex Search...');
        }

        /*******************/
        /* RENDER VIEWPORT */
        /*******************/

        // Persistent DOM structure
        var $root = $('<div class="jshex"></div>');
        var $viewport = $('<div class="jshex-viewport"></div>');
        var $status = $('<div class="jshex-status"></div>');
        var $addresses = $('<div class="jshex-addresses"></div>');
        var $hex = $('<div class="jshex-hex"></div>');
        var $ascii = $('<div class="jshex-ascii"></div>');
        var $toolbar = $('<div class="jshex-toolbar"></div>');
        var $geometry = $('<span class="jshex-geometry"></span>');
        var $searchButton = $('<button type="button" class="jshex-search-button">Search</button>');
        var $searchControls = $('<div class="jshex-search-controls"></div>');
        $searchControls.hide();
        var $searchMode = $(
            '<select class="jshex-search-mode">' +
                '<option value="hex">HEX</option>' +
                '<option value="ascii">ASCII</option>' +
            '</select>'
        );
        var $searchInput = $(
            '<input type="text" class="jshex-search-input" autocomplete="off">'
        );
        var $searchPrev = $(
            '<button type="button" class="jshex-search-prev">◀</button>'
        );
        var $searchNext = $(
            '<button type="button" class="jshex-search-next">▶</button>'
        );
        var $searchCount = $('<span class="jshex-search-count">0/0</span>');
        var $goToButton = $('<button type="button" class="jshex-goto-button">Go to</button>');
        var $goToControls = $('<div class="jshex-goto-controls"></div>');
        $goToControls.hide();
        var $goToInput = $('<input type="text" class="jshex-goto-input" placeholder="Offset..." autocomplete="off">');

        var toolbarGroups = {
            search: {
                controls: $searchControls,
                input: $searchInput
            },
            goto: {
                controls: $goToControls,
                input: $goToInput
            }
        };

        /**
         * Builds and attaches the persistent viewer DOM structure.
         *
         * Assembles the address and HEX columns, the optional ASCII column,
         * the enabled toolbar control groups and the geometry indicator.
         */
        function initializeDOM() {
            if (config.allowSearch) {
                if (config.allowASCII) {
                    $searchControls.append($searchMode);
                }

                $searchControls.append(
                    $searchInput, $searchPrev,
                    $searchNext, $searchCount
                );

                $toolbar.append($searchButton);
            }

            if (config.allowGoTo) {
                $goToControls.append($goToInput);
                $toolbar.append($goToButton);
            }

            if (config.allowSearch) {
                $toolbar.append($searchControls);
            }

            if (config.allowGoTo) {
                $toolbar.append($goToControls);
            }

            $viewport.append($addresses, $hex);

            if (config.allowASCII) {
                $viewport.append($ascii);
            }

            $status.append($toolbar, $geometry);
            $root.append($viewport, $status);
            $container.empty().append($root);
        }

        /**
         * Renders the visible portion of the data buffer.
         *
         * Builds the address, hexadecimal and optional ASCII columns,
         * highlights the current search match and updates the viewport
         * geometry information.
         *
         * Does not notify viewport changes, allowing intermediate
         * rendering during geometry adjustments.
         */
        function render() {
            var addressesHTML = '';
            var hexHTML = '';
            var asciiHTML = '';

            var offset = state.firstVisibleOffset;
            var line;
            var column;

            var matchStart = getCurrentMatch();
            var matchEnd = matchStart + search.pattern.length;

            for (line = 0; line < state.visibleLines; line++) {
                var lineOffset = offset;

                // Render the line address
                addressesHTML += '<div class="jshex-line">';

                if (lineOffset >= 0 && lineOffset < state.data.length) {
                    addressesHTML += toHex(lineOffset, 8);
                } else {
                    addressesHTML += '&nbsp;';
                }

                addressesHTML += '</div>';

                // Start the HEX and ASCII rows
                hexHTML += '<div class="jshex-line">';

                if (config.allowASCII) {
                    asciiHTML += '<div class="jshex-line">';
                }

                for (column = 0; column < state.bytesPerLine; column++) {

                    if (offset >= 0 && offset < state.data.length) {

                        var value = state.data[offset];

                        var activeClass =
                            matchStart >= 0 &&
                            offset >= matchStart &&
                            offset < matchEnd
                                ? ' jshex-match-active'
                                : '';

                        var hexText = toHex(value, 2) +
                            (offset < state.data.length - 1 &&
                             column < state.bytesPerLine - 1 ? ' ' : '');

                        hexHTML += '<span class="jshex-byte' + activeClass +
                            '" data-offset="' + offset + '">' +
                            hexText + '</span>';

                        if (config.allowASCII) {
                            asciiHTML += '<span class="jshex-char' + activeClass +
                                '" data-offset="' + offset + '">' +
                                escapeHtml(toAscii(value)) + '</span>';
                        }
                    } else {
                        hexHTML += '<span class="jshex-byte jshex-empty"></span>';

                        if (config.allowASCII) {
                            asciiHTML += '<span class="jshex-char jshex-empty"></span>';
                        }
                    }
                    offset++;
                }

                hexHTML += '</div>';

                if (config.allowASCII) {
                    asciiHTML += '</div>';
                }
            }

            // Update viewport columns
            $addresses.html(addressesHTML);
            $hex.html(hexHTML);

            if (config.allowASCII) {
                $ascii.html(asciiHTML);
            }

            $geometry.text(
                state.bytesPerLine + ' bytes/line · ' +
                state.visibleLines + ' lines'
            );
        }

        /**
         * Notifies the application of effective viewport changes.
         *
         * Compares the current geometry and offset with the last recorded
         * viewport state to avoid redundant notifications.
         *
         * Records the initial state without invoking the callback.
         * Updates the recorded state before invoking the callback to
         * avoid repeated notifications of the same state during
         * synchronous callback execution.
         *
         * The callback receives bytesPerLine, visibleLines and
         * firstVisibleOffset, in that order.
         *
         * Must be called after viewport changes have been finalized.
         */
        function notifyViewportChange() {
            if (lastViewport !== null &&
                lastViewport.bytesPerLine === state.bytesPerLine &&
                lastViewport.visibleLines === state.visibleLines &&
                lastViewport.firstVisibleOffset === state.firstVisibleOffset) {
                return;
            }

            var initialized = lastViewport !== null;

            lastViewport = {
                bytesPerLine: state.bytesPerLine,
                visibleLines: state.visibleLines,
                firstVisibleOffset: state.firstVisibleOffset
            };

            if (initialized && config.onViewportChange !== null) {
                config.onViewportChange(
                    lastViewport.bytesPerLine,
                    lastViewport.visibleLines,
                    lastViewport.firstVisibleOffset
                );
            }
        }

        /******************/
        /* EVENT HANDLERS */
        /******************/

        /**
         * Handles keyboard navigation, geometry and toolbar shortcuts.
         *
         * Supports arrow keys, page navigation, viewport resizing,
         * search mode selection, match navigation and Go to.
         * Feature-specific shortcuts respect the instance configuration.
         *
         * @param {jQuery.Event} event - Keyboard event.
         */
        function handleKeyDown(event) {
            if (event.ctrlKey) {
                switch (event.which) {
                    case 37: // Ctrl + Left
                        if (!config.allowHorizontalResize) { return; }
                        setBytesPerLine(state.bytesPerLine - 1);
                        break;
                    case 38: // Ctrl + Up
                        if (!config.allowVerticalResize) { return; }
                        setVisibleLines(state.visibleLines - 1);
                        break;
                    case 39: // Ctrl + Right
                        if (!config.allowHorizontalResize) { return; }
                        setBytesPerLine(state.bytesPerLine + 1);
                        break;
                    case 40: // Ctrl + Down
                        if (!config.allowVerticalResize) { return; }
                        setVisibleLines(state.visibleLines + 1);
                        break;
                    case 65: // Ctrl + A: ASCII search
                        if (!config.allowSearch || !config.allowASCII) {
                            return;
                        }
                        $searchMode.val('ascii');
                        showToolbar('search');
                        break;

                    case 70: // Ctrl + F: search
                        if (!config.allowSearch) { return; }
                        showToolbar('search');
                        break;

                    case 71: // Ctrl + G: Go To
                        if (!config.allowGoTo) { return; }
                        showToolbar('goto');
                        break;

                    case 72: // Ctrl + H: HEX search
                        if (!config.allowSearch) { return; }
                        $searchMode.val('hex');
                        showToolbar('search');
                        break;
                    default:
                        return;
                }
            } else {
                switch (event.which) {
                    case 33: // Page Up
                        pageUp();
                        break;
                    case 34: // Page Down
                        pageDown();
                        break;
                    case 37: // Left
                        moveLeft();
                        break;
                    case 38: // Up
                        lineUp();
                        break;
                    case 39: // Right
                        moveRight();
                        break;
                    case 40: // Down
                        lineDown();
                        break;
                    case 114: // F3
                        if (!config.allowSearch) { return; }
                        if (event.shiftKey) {
                            previousMatch();
                        } else {
                            nextMatch();
                        }
                        updateSearchCount();
                        break;
                    default:
                        return;
                }
            }
            event.preventDefault();
        }

        /**
         * Handles mouse wheel navigation within the viewport.
         *
         * Scrolls vertically by default or horizontally when Shift
         * is pressed.
         *
         * @param {jQuery.Event} event - Mouse wheel event.
         */
        function handleMouseWheel(event) {
            var delta = event.originalEvent.deltaY;
            if (event.shiftKey) {
                if (delta < 0) {
                    moveLeft();
                } else if (delta > 0) {
                    moveRight();
                }
            } else {
                if (delta < 0) {
                    lineUp();
                } else if (delta > 0) {
                    lineDown();
                }
            }
            event.preventDefault();
        }

        /**
         * Checks whether a keyboard shortcut should reach the viewer.
         *
         * Only shortcuts associated with enabled features are accepted.
         *
         * @param {jQuery.Event} event - Keyboard event.
         * @returns {boolean} True if the shortcut should propagate.
         */
        function isViewerShortcut(event) {
            return (config.allowSearch && event.which === 114) ||
                (event.ctrlKey &&
                 ((config.allowSearch && config.allowASCII && event.which === 65) ||
                  (config.allowSearch && event.which === 70) ||
                  (config.allowGoTo && event.which === 71) ||
                  (config.allowSearch && event.which === 72)));
        }

        /**
         * Registers event handlers for the search controls.
         *
         * Handles search mode changes, placeholder updates, input filtering,
         * match navigation, toolbar toggling and keyboard shortcut propagation.
         */
        function initializeSearchEvents() {
            $searchButton.on('click', function () {
                toggleToolbar('search');
            });

            $searchMode.on('change', function () {
                $searchInput.val('');
                updateSearchPlaceholder();
                updateSearch();
            });

            $searchInput.on('input', function () {
                if ($searchMode.val() === 'hex') {
                    var text = $searchInput.val();
                    var filtered = text.replace(/[^0-9a-fA-F\s]/g, '');
                    if (text !== filtered) {
                        $searchInput.val(filtered);
                    }
                }
                updateSearch();
            });

            $searchInput.on('keydown', function (event) {
                if (event.which === 27) { // Esc
                    $searchControls.hide();
                    $container.focus();
                    event.preventDefault();
                }
                if (!isViewerShortcut(event)) {
                    event.stopPropagation();
                }
            });

            $searchPrev.on('click', function () {
                previousMatch();
                updateSearchCount();
                $searchInput.focus();
            });

            $searchNext.on('click', function () {
                nextMatch();
                updateSearchCount();
                $searchInput.focus();
            });
        }

        /**
         * Registers event handlers for the Go to controls.
         */
        function initializeGoToEvents() {
            $goToButton.on('click', function () {
                toggleToolbar('goto');
            });

            $goToInput.on('input', function () {
                var value = $(this).val();
                var filtered = value.replace(/[^0-9a-fA-F]/g, '');

                if (value !== filtered) {
                    $(this).val(filtered);
                }
            });

            $goToInput.on('keydown', function (event) {
                switch (event.which) {
                    case 13: // Enter
                        if (goToOffset()) {
                            $goToControls.hide();
                            $container.focus();
                        }
                        event.preventDefault();
                        break;

                    case 27: // Esc
                        $goToControls.hide();
                        $container.focus();
                        event.preventDefault();
                        break;
                }

                if (!isViewerShortcut(event)) {
                    event.stopPropagation();
                }
            });
        }

        /**
         * Toggles a toolbar control group.
         *
         * @param {string} mode - Control group to toggle.
         */
        function toggleToolbar(mode) {
            if (toolbarGroups[mode].controls.is(':visible')) {
                toolbarGroups[mode].controls.hide();
                $container.focus();
            } else {
                showToolbar(mode);
            }
        }

        /**
         * Opens a toolbar control group and focuses its input.
         *
         * Hides other control groups and updates the search placeholder
         * when opening the search controls.
         *
         * @param {string} mode - Control group to open.
         */
        function showToolbar(mode) {
            Object.keys(toolbarGroups).forEach(function (key) {
                toolbarGroups[key].controls.hide();
            });

            if (mode === 'search') {
                updateSearchPlaceholder();
            }

            var group = toolbarGroups[mode];
            group.controls.css('display', 'inline-flex');
            group.input.focus().select();
        }

        /******************/
        /* INITIALIZATION */
        /******************/

        $container.attr('tabindex', 0);
        $container.on('keydown', handleKeyDown);
        $container.on('wheel', handleMouseWheel);
        initializeDOM();
        if (config.allowSearch) { initializeSearchEvents(); }
        if (config.allowGoTo) { initializeGoToEvents(); }

        // Render and fit the initial viewport, then ensure its state
        // is recorded without notifying the application.
        render();
        fitBytesPerLine();
        notifyViewportChange();

        var resizeObserver = new ResizeObserver(function () {
            fitBytesPerLine();
        });
        resizeObserver.observe($container[0]);

        /***********/
        /* CLEANUP */
        /***********/

        /**
         * Destroys the viewer instance and releases its resources.
         *
         * Disconnects the resize observer, removes container event
         * handlers and clears the viewer container.
         */
        function destroy() {
            resizeObserver.disconnect();

            $container.off('keydown', handleKeyDown);
            $container.off('wheel', handleMouseWheel);

            $container.empty();
        }

        /**************/
        /* PUBLIC API */
        /**************/

        return {
            refresh: render,
            destroy: destroy,
            setBytesPerLine: setBytesPerLine,
            setVisibleLines: setVisibleLines,
            setFirstVisibleOffset: setFirstVisibleOffset,
            moveLeft: moveLeft,
            moveRight: moveRight,
            lineUp: lineUp,
            lineDown: lineDown,
            pageUp: pageUp,
            pageDown: pageDown
        };
    }

    return {
        create: create
    };

})();
