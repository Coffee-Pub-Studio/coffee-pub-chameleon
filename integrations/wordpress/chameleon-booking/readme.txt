=== Booking Page ===
Contributors: coffeepub
Tags: booking, appointment, schedule, embed
Requires at least: 5.8
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 0.1.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Put a booking page from your own server on your website, with a shortcode or a block.

== Description ==

A visitor picks a time on your booking page without leaving your website. The plugin writes one frame that shows the page, and, when you have the small resizing script on, fits the frame to the page.

The plugin makes no request itself. It sends nothing to anyone, stores one optional setting (a default server address) and writes no files. Your visitor's browser loads the booking page and its resizing script from your own server.

Shortcode, with any one of these:

* `[booking_page address="https://your-server/shared/CODE"]`
* `[booking_page address="https://your-server/embed/CODE"]`
* `[booking_page address="CODE" server="https://your-server"]`

With a default server address set in Settings > Booking page, the code alone is enough: `[booking_page address="CODE"]`.

Optional: `height="800"` (the least height in pixels, 200 to 4000; the default is 640) and `transparent="yes"` (the website's own background shows behind the page).

The block "Booking Page" does the same: add it and type the address in the panel on the right.

== Installation ==

1. On the booking page in your server, under "Your website", add this website's address (for example https://www.example.com). Without that the browser shows a refused box.
2. In WordPress, go to Plugins > Add New > Upload Plugin, choose the zip from the release, install and activate it.
3. Optional: Settings > Booking page, type your server's address.
4. Add the shortcode or the block to a page.

== Frequently Asked Questions ==

= The page shows a refused box, or a blank frame. =

This website is not listed on the booking page. In your server, open the booking page, find "Your website" and add this website's address, such as https://www.example.com (the start of the address only: no path, and exactly the one your visitors see, with or without www). Then reload.

= Can I use an address that does not start with https? =

No. The plugin shows nothing for an address that is not https.

= Does the plugin call my server from WordPress? =

No. Only your visitor's browser does.

== Changelog ==

= 0.1.0 =
* First version: the shortcode, the block and the settings page.
