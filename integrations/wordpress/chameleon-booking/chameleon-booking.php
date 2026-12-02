<?php
/**
 * Plugin Name:       Booking Page
 * Description:       Put a booking page from your own server on your website, with a shortcode or a block.
 * Version:           0.1.0
 * Requires at least: 5.8
 * Requires PHP:      7.4
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       chameleon-booking
 *
 * @package ChameleonBooking
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

// What a booking page's address is made of. The same strings are tested by tools/check-wordpress-plugin.mjs.
// A token: 43 letters, digits, "-" or "_". A host: dot-separated labels (letters, digits, hyphens), an optional port 1 to 65535.
define( 'CHAMELEON_BOOKING_TOKEN', '[A-Za-z0-9_-]{43}' );
define( 'CHAMELEON_BOOKING_HOST', '(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*(?::[1-9][0-9]{0,4})?' );
define( 'CHAMELEON_BOOKING_OPTION', 'chameleon_booking_server' );

/**
 * A server address as https://host[:port], or '' when it is not one.
 *
 * @param mixed $server What was typed.
 * @return string
 */
function chameleon_booking_origin( $server ) {
	if ( ! is_string( $server ) ) {
		return '';
	}
	$server = strtolower( trim( $server ) );
	$server = rtrim( $server, '/' );
	if ( strlen( $server ) > 270 || ! preg_match( '~^https://' . CHAMELEON_BOOKING_HOST . '$~D', $server ) ) {
		return '';
	}
	if ( preg_match( '~:([0-9]+)$~', $server, $m ) && (int) $m[1] > 65535 ) {
		return '';
	}
	return $server;
}

/**
 * The server and the token of a booking page from what was typed: a /shared/ address, an /embed/ address, or a bare token
 * with a server. Returns array( origin, token ), or null when it is none of those.
 *
 * @param string $address What was typed.
 * @param string $server  The server for a bare token ('' for the default one in Settings).
 * @return array|null
 */
function chameleon_booking_parse( $address, $server = '' ) {
	if ( ! is_string( $address ) ) {
		return null;
	}
	$address = trim( $address );
	if ( preg_match( '~^(https://[^/?#\s]+)/(?:shared|embed)/(' . CHAMELEON_BOOKING_TOKEN . ')/?$~iD', $address, $m ) ) {
		$origin = chameleon_booking_origin( $m[1] );
		return '' === $origin ? null : array( $origin, $m[2] );
	}
	if ( preg_match( '~^' . CHAMELEON_BOOKING_TOKEN . '$~D', $address ) ) {
		$origin = chameleon_booking_origin( '' !== trim( (string) $server ) ? $server : get_option( CHAMELEON_BOOKING_OPTION, '' ) );
		return '' === $origin ? null : array( $origin, $address );
	}
	return null;
}

/**
 * The frame, as html. Used by the shortcode and the block.
 *
 * @param array $atts address, server, height, transparent.
 * @return string
 */
function chameleon_booking_render( $atts ) {
	$atts   = is_array( $atts ) ? $atts : array();
	$parsed = chameleon_booking_parse(
		isset( $atts['address'] ) ? $atts['address'] : '',
		isset( $atts['server'] ) ? $atts['server'] : ''
	);
	if ( null === $parsed ) {
		if ( current_user_can( 'edit_posts' ) ) {
			return '<p>' . esc_html__( 'Booking Page: this is not a booking page address. Use the address the booking page gives you, starting with https://.', 'chameleon-booking' ) . '</p>';
		}
		return '';
	}
	list( $origin, $token ) = $parsed;

	$height = isset( $atts['height'] ) ? (int) $atts['height'] : 640;
	if ( $height < 200 || $height > 4000 ) {
		$height = 640;
	}
	$clear = isset( $atts['transparent'] ) && in_array( strtolower( (string) $atts['transparent'] ), array( 'yes', 'true', '1' ), true );
	$src   = $origin . '/embed/' . $token . ( $clear ? '?bg=transparent' : '' );

	// The small script that fits the frame to the page. Optional; one tag per server, however many frames.
	$handle = 'chameleon-booking-' . substr( md5( $origin ), 0, 8 );
	wp_enqueue_script(
		$handle,
		$origin . '/embed.js',
		array(),
		null, // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- the server's own file, no version to give.
		array(
			'in_footer' => true,
			'strategy'  => 'async',
		)
	);
	$GLOBALS['chameleon_booking_origins'][ $handle ] = $origin;

	return sprintf(
		'<iframe src="%1$s" title="%2$s" style="border:0;width:100%%;min-height:%3$dpx" loading="lazy"></iframe>',
		esc_url( $src, array( 'https' ) ),
		esc_attr__( 'Book a time', 'chameleon-booking' ),
		(int) $height
	);
}

/**
 * [booking_page address="..." server="..." height="640" transparent="yes"]
 *
 * @param array|string $atts Shortcode attributes.
 * @return string
 */
function chameleon_booking_shortcode( $atts ) {
	$atts = shortcode_atts(
		array(
			'address'     => '',
			'server'      => '',
			'height'      => '640',
			'transparent' => 'no',
		),
		$atts,
		'booking_page'
	);
	return chameleon_booking_render( $atts );
}
add_shortcode( 'booking_page', 'chameleon_booking_shortcode' );

/**
 * Where the resizing script is told its server's address (for pages that move or combine scripts).
 *
 * @param string $tag    The script tag.
 * @param string $handle The script handle.
 * @return string
 */
function chameleon_booking_script_tag( $tag, $handle ) {
	if ( empty( $GLOBALS['chameleon_booking_origins'][ $handle ] ) ) {
		return $tag;
	}
	return str_replace( '<script ', '<script data-origin="' . esc_attr( $GLOBALS['chameleon_booking_origins'][ $handle ] ) . '" ', $tag );
}
add_filter( 'script_loader_tag', 'chameleon_booking_script_tag', 10, 2 );

/**
 * The block: a dynamic block drawn by the same function.
 */
function chameleon_booking_register_block() {
	register_block_type(
		__DIR__,
		array(
			'render_callback' => 'chameleon_booking_render',
		)
	);
}
add_action( 'init', 'chameleon_booking_register_block' );

/**
 * Settings > Booking page.
 */
function chameleon_booking_menu() {
	add_options_page(
		__( 'Booking page', 'chameleon-booking' ),
		__( 'Booking page', 'chameleon-booking' ),
		'manage_options',
		'chameleon-booking',
		'chameleon_booking_settings_page'
	);
}
add_action( 'admin_menu', 'chameleon_booking_menu' );

/**
 * Keeps only an https server address.
 *
 * @param mixed $value What was typed.
 * @return string
 */
function chameleon_booking_sanitize_server( $value ) {
	$value = esc_url_raw( sanitize_text_field( is_string( $value ) ? $value : '' ), array( 'https' ) );
	if ( '' === $value ) {
		return '';
	}
	$origin = chameleon_booking_origin( $value );
	if ( '' === $origin ) {
		add_settings_error( CHAMELEON_BOOKING_OPTION, 'chameleon_booking_bad', __( 'The server address must start with https:// and hold only the server, such as https://meet.example.com.', 'chameleon-booking' ) );
		return (string) get_option( CHAMELEON_BOOKING_OPTION, '' );
	}
	return $origin;
}

/**
 * The settings are saved through WordPress's own options.php, which checks the nonce and the capability.
 */
function chameleon_booking_register_settings() {
	register_setting(
		'chameleon_booking',
		CHAMELEON_BOOKING_OPTION,
		array(
			'type'              => 'string',
			'sanitize_callback' => 'chameleon_booking_sanitize_server',
			'default'           => '',
		)
	);
}
add_action( 'admin_init', 'chameleon_booking_register_settings' );

/**
 * The settings page.
 */
function chameleon_booking_settings_page() {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( esc_html__( 'You are not allowed to change these settings.', 'chameleon-booking' ), '', array( 'response' => 403 ) );
	}
	?>
	<div class="wrap">
		<h1><?php echo esc_html__( 'Booking page', 'chameleon-booking' ); ?></h1>
		<form method="post" action="options.php">
			<?php settings_fields( 'chameleon_booking' ); ?>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row"><label for="chameleon_booking_server"><?php echo esc_html__( 'Server address', 'chameleon-booking' ); ?></label></th>
					<td>
						<input type="url" id="chameleon_booking_server" name="<?php echo esc_attr( CHAMELEON_BOOKING_OPTION ); ?>" value="<?php echo esc_attr( (string) get_option( CHAMELEON_BOOKING_OPTION, '' ) ); ?>" class="regular-text" placeholder="https://meet.example.com" />
						<p class="description"><?php echo esc_html__( 'Optional. Used when a shortcode or block holds only the booking page code, without its server.', 'chameleon-booking' ); ?></p>
					</td>
				</tr>
			</table>
			<?php submit_button(); ?>
		</form>
		<h2><?php echo esc_html__( 'Before it shows', 'chameleon-booking' ); ?></h2>
		<p><?php echo esc_html__( 'This website must be listed on the booking page, in the product, under "Your website". Until it is, the browser shows a refused box instead of the booking page.', 'chameleon-booking' ); ?></p>
		<p><?php echo esc_html__( 'Use it as [booking_page address="https://your-server/shared/..."], or add the Booking Page block.', 'chameleon-booking' ); ?></p>
	</div>
	<?php
}
