/* The Booking Page block's editor side: one field for the address. The page itself is drawn on the server. No build step. */
( function ( wp ) {
	var el = wp.element.createElement;
	var __ = wp.i18n.__;

	wp.blocks.registerBlockType( 'chameleon-booking/booking-page', {
		edit: function ( props ) {
			var a = props.attributes;
			var blockProps = wp.blockEditor.useBlockProps();
			return el(
				'div',
				blockProps,
				el(
					wp.blockEditor.InspectorControls,
					null,
					el(
						wp.components.PanelBody,
						{ title: __( 'Booking page', 'chameleon-booking' ) },
						el( wp.components.TextControl, {
							label: __( 'Address', 'chameleon-booking' ),
							help: __( 'The booking page address, starting with https://.', 'chameleon-booking' ),
							value: a.address,
							onChange: function ( v ) { props.setAttributes( { address: v } ); }
						} ),
						el( wp.components.ToggleControl, {
							label: __( 'Show the website behind it', 'chameleon-booking' ),
							checked: !! a.transparent,
							onChange: function ( v ) { props.setAttributes( { transparent: !! v } ); }
						} )
					)
				),
				el( 'p', null, a.address
					? __( 'Booking page: ', 'chameleon-booking' ) + a.address
					: __( 'Booking page: add its address in the panel on the right.', 'chameleon-booking' ) )
			);
		},
		save: function () { return null; }
	} );
} )( window.wp );
