var jsHex = (function () {

    /**
     * Creates an independent hexadecimal viewer instance.
     *
     * Initializes the viewport, search controls, keyboard navigation
     * and automatic geometry adjustment.
     *
     * @param {HTMLElement|string|jQuery} container - Viewer container.
     * @param {Uint8Array} data - Binary data to display.
     * @param {Object} [options] - Reserved for future configuration.
     * @returns {Object} Viewer instance with navigation, geometry,
     *     refresh and cleanup methods.
     */
    function create(container, data, options) {

        var $container = $(container);

        var state = {
            data: data,
            bytesPerLine: 16,
            visibleLines: 8,
            firstVisibleOffset: 0
        };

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
        }

        /**
         * Changes the number of bytes displayed per line.
         *
         * Rejects invalid values and restores the previous geometry
         * if the requested width exceeds the available space.
         *
         * @param {number} value - Requested number of bytes per line.
         */
        function setBytesPerLine(value) {
            value = parseInt(value, 10);

            if (!Number.isInteger(value) ||
                value < 1 ||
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
        }

        /**
         * Changes the number of visible viewport lines.
         *
         * @param {number} value - Requested number of visible lines.
         */
        function setVisibleLines(value) {
            value = parseInt(value, 10);

            if (!Number.isInteger(value) ||
                value < 1 ||
                value === state.visibleLines) {
                return;
            }

            state.visibleLines = value;
            render();
        }

        /*************************/
        /* SET VIEWPORT POSITION */
        /*************************/

        /**
         * Sets the offset of the first visible byte position.
         *
         * Updates the viewport only if the offset has changed.
         * Negative offsets are allowed for horizontal alignment.
         * The caller is responsible for providing a valid offset.
         *
         * @param {number} value - New first visible offset.
         */
        function setFirstVisibleOffset(value) {
            if (value === state.firstVisibleOffset) { return; }
            state.firstVisibleOffset = value;
            render();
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
            '<input type="text" class="jshex-search-input" ' +
            'placeholder="Search..." autocomplete="off">'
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
         * Assembles the address, HEX and ASCII columns, the toolbar
         * with its control groups, and the geometry indicator.
         */
        function initializeDOM() {
            $searchControls.append(
                $searchMode, $searchInput, $searchPrev,
                $searchNext, $searchCount
            );

            $goToControls.append($goToInput);

            $toolbar.append(
                $searchButton, $goToButton,
                $searchControls, $goToControls
            );
            $viewport.append($addresses, $hex, $ascii);
            $status.append($toolbar, $geometry);
            $root.append($viewport, $status);
            $container.empty().append($root);
        }

        /**
         * Renders the visible portion of the data buffer.
         *
         * Builds the address, hexadecimal and ASCII columns, highlights the
         * current search match and updates the viewport geometry information.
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
                asciiHTML += '<div class="jshex-line">';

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

                        asciiHTML += '<span class="jshex-char' + activeClass +
                            '" data-offset="' + offset + '">' +
                            escapeHtml(toAscii(value)) + '</span>';
                    } else {
                        hexHTML += '<span class="jshex-byte jshex-empty"></span>';
                        asciiHTML += '<span class="jshex-char jshex-empty"></span>';
                    }
                    offset++;
                }
                hexHTML += '</div>';
                asciiHTML += '</div>';
            }

            // Update viewport columns
            $addresses.html(addressesHTML);
            $hex.html(hexHTML);
            $ascii.html(asciiHTML);

            $geometry.text(
                state.bytesPerLine + ' bytes/line · ' +
                state.visibleLines + ' lines'
            );
        }

        /******************/
        /* EVENT HANDLERS */
        /******************/

        /**
         * Handles keyboard navigation, geometry and toolbar shortcuts.
         *
         * Supports arrow keys, page navigation, viewport resizing,
         * search mode selection, match navigation and Go to.
         *
         * @param {jQuery.Event} event - Keyboard event.
         */
        function handleKeyDown(event) {
            if (event.ctrlKey) {
                switch (event.which) {
                    case 37: // Ctrl + Left
                        setBytesPerLine(state.bytesPerLine - 1);
                        break;
                    case 38: // Ctrl + Up
                        setVisibleLines(state.visibleLines - 1);
                        break;
                    case 39: // Ctrl + Right
                        setBytesPerLine(state.bytesPerLine + 1);
                        break;
                    case 40: // Ctrl + Down
                        setVisibleLines(state.visibleLines + 1);
                        break;
                    case 65: // Ctrl + A: ASCII search
                        $searchMode.val('ascii');
                        showToolbar('search');
                        break;

                    case 70: // Ctrl + F: search
                        showToolbar('search');
                        break;

                    case 71: // Ctrl + G: Go To
                        showToolbar('goto');
                        break;

                    case 72: // Ctrl + H: HEX search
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
         * @param {jQuery.Event} event - Keyboard event.
         * @returns {boolean} True if the shortcut should propagate.
         */
        function isViewerShortcut(event) {
            return event.which === 114 || // F3
                (event.ctrlKey &&
                 (event.which === 65 ||  // Ctrl+A
                  event.which === 70 ||  // Ctrl+F
                  event.which === 71 ||  // Ctrl+G
                  event.which === 72));  // Ctrl+H
        }

        /**
         * Registers event handlers for the search controls.
         *
         * Handles search mode changes, input filtering, match navigation,
         * toolbar toggling and keyboard shortcut propagation.
         */
        function initializeSearchEvents() {
            $searchButton.on('click', function () {
                toggleToolbar('search');
            });

            $searchMode.on('change', function () {
                $searchInput.val('');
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
         * @param {string} mode - Control group to open.
         */
        function showToolbar(mode) {
            Object.keys(toolbarGroups).forEach(function (key) {
                toolbarGroups[key].controls.hide();
            });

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
        initializeSearchEvents();
        initializeGoToEvents();
        render();
        fitBytesPerLine();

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
