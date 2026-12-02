<?php
/**
 * Removes the plugin's one setting when the plugin is deleted.
 *
 * @package ChameleonBooking
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

delete_option( 'chameleon_booking_server' );
