# Changelog

All notable changes to jsHex will be documented in this file.

## [0.3.0]

### Added

- Per-instance configuration options.
- Optional ASCII display and ASCII search.
- Ability to disable Search and Go to controls independently.
- Independent control of horizontal and vertical resizing shortcuts.
- Configurable initial viewport dimensions and starting offset.
- Configurable maximum viewport dimensions.
- `onViewportChange` callback for effective viewport changes, enabling application-managed synchronization between viewer instances.
- Synchronized viewer example in the standalone demo.

### Changed

- Search input placeholder now reflects the selected search mode.
- Improved source code documentation and CSS organization.
- Extended README with configuration options, viewport notifications and synchronization documentation.

### Fixed

- Unnecessary trailing space after the last hexadecimal byte in each viewport line.

## [0.2.0]

### Added

- Initial public release.

