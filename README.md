# jsHex

**A lightweight, embeddable hexadecimal viewer for web applications.**

jsHex is a JavaScript hexadecimal viewer that displays binary data in hexadecimal and optionally ASCII formats, providing keyboard navigation, pattern searching, direct offset navigation, and automatic viewport adjustment.

Designed as a reusable component, jsHex can be embedded into existing web applications and supports multiple independent viewer instances.

**Current version:** 0.3.0

See the [CHANGELOG](CHANGELOG.md) for the version history.

## Features

- **Read-only viewer:** Displays binary data without modifying its contents.
- **Hexadecimal and optional ASCII display:** Binary data is presented in synchronized offset, hexadecimal and optional ASCII columns.
- **Flexible navigation:** Navigate through the data by bytes, lines, or pages using keyboard shortcuts and mouse wheel controls.
- **Hexadecimal and ASCII search:** Find byte sequences or text, including overlapping matches, with highlighting and navigation between results.
- **Direct offset navigation:** Jump directly to a specified hexadecimal offset.
- **Configurable features:** Enable or disable ASCII display and search, search controls, direct offset navigation, and manual viewport resizing.
- **Configurable viewport:** Set initial dimensions, geometry limits and starting offset, and adjust the viewport through keyboard shortcuts or the JavaScript API.
- **Automatic width adjustment:** The viewer reduces the number of bytes per line when necessary to fit the available container width.
- **Viewport change notifications:** An optional callback reports effective changes in viewport geometry and position.
- **Responsive toolbar:** Search and Go to controls adapt to the available container width.
- **Multiple independent instances:** Each viewer maintains its own configuration, data, viewport position, search state, and controls.
- **Viewer synchronization:** Applications can synchronize multiple viewers through viewport change notifications and the JavaScript API.
- **Simple integration:** Create and destroy viewer instances through a small JavaScript API.

## Requirements

jsHex is designed to run directly in a web browser.

- JavaScript enabled.
- jQuery.
- No build tools or additional frameworks required.

## Installation

Include the jsHex stylesheet and JavaScript file in your HTML page. Make sure jQuery is loaded before jsHex.

```html
<link rel="stylesheet" href="jsHex.css">

<script src="jquery.min.js"></script>
<script src="jsHex.js"></script>
```

File paths should be adjusted to match your application's directory structure.

## Quick Start

Create an HTML container for the viewer:

```html
<div id="hex-viewer"></div>
```

Prepare the binary data and initialize jsHex:

```javascript
const data = new Uint8Array([
    0x48, 0x65, 0x6C, 0x6C,
    0x6F, 0x20, 0x4D, 0x53,
    0x58, 0x21
]);

const viewer = jsHex.create(
    "#hex-viewer",
    data
);
```

The object returned by `jsHex.create()` exposes methods for controlling the viewer and releasing its resources.

See the **JavaScript API** section for the complete method reference.

## User Interface

jsHex provides an interactive hexadecimal viewer organized into two or three synchronized columns:

- **Offset:** Displays the hexadecimal address of the first byte in each line.
- **Hexadecimal:** Displays the byte values in hexadecimal notation.
- **ASCII (optional):** Displays the printable ASCII representation of each byte.

### Viewport

The viewport displays a portion of the binary data, starting at a given offset.

The number of bytes per line and the number of visible lines are configurable. The viewer also adapts to the available container width, automatically reducing the number of bytes per line when necessary.

The current viewport geometry is displayed in the toolbar.

The initial viewport dimensions and starting offset can be specified when creating the viewer. Maximum dimensions can also be configured independently for each instance.

### Navigation

Users can navigate through the binary data using the keyboard and mouse.

Navigation works by changing the starting offset of the viewport, moving it forward or backward by:

- **One byte:** Shift the viewport by a single byte.
- **One line:** Shift the viewport by the number of bytes per line.
- **One page:** Shift the viewport by the number of bytes currently displayed.

### Toolbar

The Search and Go to controls share a compact toolbar. Only one control group can be expanded at a time.

Clicking the active toolbar button closes its controls. Pressing Escape also closes the active controls.

The toolbar adapts to the available container width, wrapping its elements when necessary.

Search and Go to controls can be independently disabled through the viewer configuration.

### Search

The **Search** button opens a search toolbar supporting two modes:

- **HEX:** Search for hexadecimal byte sequences.
- **ASCII:** Search for text strings.

When ASCII support is disabled, only hexadecimal search is available and the search mode selector is hidden.

The search input placeholder reflects the currently selected search mode.

The currently selected match is highlighted in the viewer. The toolbar displays the number of matches and provides buttons to navigate to the previous or next occurrence.

Search results are updated when the search expression changes.

### Go to Offset

The **Go to** button opens a field for entering a hexadecimal offset.

Pressing Enter navigates to the specified hexadecimal offset, positioning it at the beginning of the viewport.

Offsets must be within the bounds of the loaded data. Invalid offsets are rejected.

## Keyboard & Mouse Controls

The following controls are available with the default viewer configuration. Feature-specific shortcuts are disabled when their corresponding features are disabled.

### Viewport Navigation

| Key | Action |
|---|---|
| Left Arrow | Move the viewport one byte backward |
| Right Arrow | Move the viewport one byte forward |
| Up Arrow | Move the viewport one line backward |
| Down Arrow | Move the viewport one line forward |
| Page Up | Move the viewport one page backward |
| Page Down | Move the viewport one page forward |

Navigation changes the starting offset of the viewport.

### Viewport Geometry

| Shortcut | Action |
|---|---|
| Ctrl + Left Arrow | Decrease bytes per line |
| Ctrl + Right Arrow | Increase bytes per line |
| Ctrl + Up Arrow | Decrease visible lines |
| Ctrl + Down Arrow | Increase visible lines |

These shortcuts adjust the viewport dimensions within the configured geometry limits and the available container width.

Horizontal and vertical resizing shortcuts can be independently disabled without affecting the corresponding JavaScript API methods or automatic width adjustment.

### Search and Go to Shortcuts

| Shortcut | Action |
|---|---|
| Ctrl + F | Open the Search controls |
| Ctrl + H | Open Search in HEX mode |
| Ctrl + A | Open Search in ASCII mode |
| Ctrl + G | Open the Go to Offset controls |
| F3 | Navigate to the next search match |
| Shift + F3 | Navigate to the previous search match |

The Search and Go to shortcuts also work when their input fields have keyboard focus.

### Search Controls

| Control | Action |
|---|---|
| HEX / ASCII selector | Change the search mode |
| Search input | Update search results as text is entered |
| Previous button | Navigate to the previous match |
| Next button | Navigate to the next match |
| Escape | Close the Search controls and return focus to the viewer |

In HEX mode, the search input accepts hexadecimal digits and whitespace only.

Changing the search mode using the selector clears the current search expression.

### Go to Offset Controls

| Key | Action |
|---|---|
| Enter | Navigate to the specified hexadecimal offset |
| Escape | Close the Go to controls without navigating |

The Go to input accepts hexadecimal digits only.

If the entered offset is valid, the viewer navigates to that position, closes the controls, and returns keyboard focus to the viewer.

If the offset is invalid or outside the data range, the controls remain open.

### Mouse Controls

The mouse wheel can be used to navigate through the binary data by changing the starting offset of the viewport.

| Mouse action | Action |
|---|---|
| Wheel up | Move the viewport one line backward |
| Wheel down | Move the viewport one line forward |
| Shift + Wheel up | Move the viewport one byte backward |
| Shift + Wheel down | Move the viewport one byte forward |

## JavaScript API

### Creating a Viewer

```javascript
const viewer = jsHex.create(container, data, options);
```

**Parameters:**

| Parameter | Description |
|---|---|
| `container` | CSS selector, DOM element, or jQuery object identifying the viewer container. |
| `data` | Binary data to display, typically a `Uint8Array`. The viewer retains a reference to the supplied data. |
| `options` | Optional object containing the viewer configuration. |

The function creates a viewer inside the specified container and returns an object exposing its public methods.

Each viewer instance maintains its own configuration, viewport geometry, navigation position, and search state.

### Configuration Options

The optional `options` object allows applications to customize each viewer instance.

#### Feature Options

| Option | Default | Description |
|---|---|---|
| `allowASCII` | `true` | Enables ASCII display and ASCII search. |
| `allowGoTo` | `true` | Enables direct offset navigation through the toolbar and keyboard shortcuts. |
| `allowSearch` | `true` | Enables search controls and keyboard shortcuts. |
| `allowHorizontalResize` | `true` | Enables manual horizontal resizing through keyboard shortcuts. |
| `allowVerticalResize` | `true` | Enables manual vertical resizing through keyboard shortcuts. |

All features are enabled by default. Set an option to `false` to disable the corresponding feature.

Disabling manual resizing does not prevent geometry changes through the JavaScript API or automatic width adjustment.

#### Geometry Options

| Option | Default | Description |
|---|---|---|
| `bytesPerLine` | `16` | Initial number of bytes per line. |
| `visibleLines` | `8` | Initial number of visible lines. |
| `maxBytesPerLine` | `Infinity` | Maximum number of bytes per line. |
| `maxVisibleLines` | `Infinity` | Maximum number of visible lines. |
| `firstVisibleOffset` | `0` | Initial starting offset of the viewport. |

Dimension options must be positive integers. Invalid values are replaced with their defaults.

Initial dimensions are constrained by the configured maximum values. The number of bytes per line may be further reduced to fit the available container width.

The initial offset must be an integer and is normalized to the data boundaries. Negative offsets are supported for horizontal alignment.

#### Callback Options

| Option | Default | Description |
|---|---|---|
| `onViewportChange` | `null` | Function invoked when the viewport geometry or starting offset changes. |

See the **Viewport Change Notifications** section for details.

**Example:**

```javascript
const viewer = jsHex.create("#hex-viewer", data, {
    allowASCII: false,
    allowGoTo: false,
    allowHorizontalResize: false,
    allowVerticalResize: false,
    bytesPerLine: 16,
    visibleLines: 8,
    maxBytesPerLine: 16,
    maxVisibleLines: 8,
    firstVisibleOffset: 0x100
});
```

This configuration creates a hexadecimal-only viewer with hexadecimal search enabled, no Go to controls, and manual resizing disabled.

### Viewport Configuration

| Method | Description |
|---|---|
| `setBytesPerLine(value)` | Sets the number of bytes displayed per line. |
| `setVisibleLines(value)` | Sets the number of visible viewport lines. |
| `setFirstVisibleOffset(value)` | Sets the starting offset of the viewport. |

**Example:**

```javascript
viewer.setBytesPerLine(16);
viewer.setVisibleLines(12);
viewer.setFirstVisibleOffset(0x100);
```

`setBytesPerLine()` rejects values below 1 or above the configured maximum and restores the previous geometry if an increase exceeds the available width.

`setVisibleLines()` requires a positive number of lines within the configured maximum.

Both methods remain available when manual resizing through keyboard shortcuts is disabled.

`setFirstVisibleOffset()` does not enforce data boundaries. The calling application is responsible for providing an appropriate offset. Negative offsets are supported to allow the first bytes of the data to appear at different positions within a viewport line.

### Viewport Change Notifications

Applications can register an optional callback through the `onViewportChange` configuration option.

The callback receives three arguments:

| Argument | Description |
|---|---|
| `bytesPerLine` | Current number of bytes per line. |
| `visibleLines` | Current number of visible lines. |
| `firstVisibleOffset` | Current starting offset of the viewport. |

**Example:**

```javascript
const viewer = jsHex.create("#hex-viewer", data, {
    onViewportChange: function (
        bytesPerLine,
        visibleLines,
        firstVisibleOffset
    ) {
        console.log(
            bytesPerLine,
            visibleLines,
            firstVisibleOffset
        );
    }
});
```

The callback is invoked synchronously when an effective change occurs in the viewport geometry or starting offset, whether caused by user interaction, automatic width adjustment or JavaScript API calls.

The callback is not invoked:

- During viewer initialization.
- When a requested geometry change is rejected.
- When the viewport state remains unchanged.
- During intermediate rendering operations.
- When `refresh()` is called.

Automatic geometry adjustments are completed before the callback is invoked.

This mechanism allows applications to react to viewport changes and coordinate multiple viewer instances without introducing dependencies between them.

### Navigation

| Method | Description |
|---|---|
| `moveLeft()` | Moves the viewport one byte backward. |
| `moveRight()` | Moves the viewport one byte forward. |
| `lineUp()` | Moves the viewport one line backward. |
| `lineDown()` | Moves the viewport one line forward. |
| `pageUp()` | Moves the viewport one page backward. |
| `pageDown()` | Moves the viewport one page forward. |

These methods change the starting offset of the viewport while respecting the navigation boundaries.

**Example:**

```javascript
viewer.moveRight();
viewer.lineDown();
viewer.pageUp();
```

### Lifecycle

| Method | Description |
|---|---|
| `refresh()` | Re-renders the viewer using its current data and viewport state. |
| `destroy()` | Destroys the viewer, removes its event handlers, disconnects its resize observer, and clears its container. |

**Example:**

```javascript
viewer.refresh();

// When the viewer is no longer needed:
viewer.destroy();
```

After calling `destroy()`, the viewer instance should no longer be used. A new instance can be created using `jsHex.create()`.

### Multiple Instances

jsHex supports multiple independent viewers on the same page.

```javascript
const viewer1 = jsHex.create("#viewer1", data1);
const viewer2 = jsHex.create("#viewer2", data2);

viewer1.setBytesPerLine(8);
viewer2.setBytesPerLine(16);
```

#### Synchronized Viewers

Although jsHex instances are independent, applications can synchronize their viewport geometry and position using the `onViewportChange` callback and the public API.

Synchronization is managed by the calling application rather than by jsHex itself. Applications can decide which viewers to synchronize, which viewport properties to share, and how to handle differences in available container width.

When implementing bidirectional synchronization, applications should prevent recursive updates between viewer instances.

**Example:**

```javascript
let synchronizing = false;

function synchronize(target, bytesPerLine, visibleLines,
                     firstVisibleOffset) {
    if (synchronizing) return;

    synchronizing = true;

    try {
        target.setBytesPerLine(bytesPerLine);
        target.setVisibleLines(visibleLines);
        target.setFirstVisibleOffset(firstVisibleOffset);
    } finally {
        synchronizing = false;
    }
}

const viewer1 = jsHex.create("#viewer1", data1, {
    onViewportChange: function (bytesPerLine, visibleLines,
                                firstVisibleOffset) {
        synchronize(viewer2, bytesPerLine, visibleLines,
                    firstVisibleOffset);
    }
});

const viewer2 = jsHex.create("#viewer2", data2, {
    onViewportChange: function (bytesPerLine, visibleLines,
                                firstVisibleOffset) {
        synchronize(viewer1, bytesPerLine, visibleLines,
                    firstVisibleOffset);
    }
});
```

The synchronization guard prevents recursive updates between viewers.

Synchronized viewers do not need to display the same binary data or buffers of the same size. This allows applications to compare different binary files while maintaining a common viewport position and geometry.


## Demo

A standalone HTML demo is provided to try jsHex without integrating it into an existing application.

The demo provides two hexadecimal viewers, each allowing users to load a local binary file and explore its contents.

Two operating modes are available:

- **Independent:** Each viewer maintains its own viewport geometry and navigation position.
- **Synchronized:** Changes to the viewport geometry or starting offset of either viewer are propagated to the other.

When synchronization is enabled, the second viewer initially adopts the viewport state of the first viewer. When synchronization is disabled, both viewers retain their current state.

Search operations remain independent, but any resulting viewport movement is synchronized.

The demo illustrates how multiple jsHex instances can be coordinated through the public API and the `onViewportChange` callback.

Open `demo.html` in a web browser or [try the live demo online](https://sapphire-msx.github.io/jsHex/demo.html).


## License

jsHex is free software distributed under the **GNU Lesser General Public License, version 3.0 only (LGPL-3.0-only)**.

See the `LICENSE` file for the complete license text.

