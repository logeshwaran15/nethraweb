<?php
/**
 * GET thumb.php?f=<file in uploads/> — a small copy of a product photo for listing pages.
 * Made on first request, then served from uploads/thumbs. Falls back to the original
 * photo if a thumbnail can't be made.
 */
$name = $_GET['f'] ?? '';
if (!preg_match('/^[A-Za-z0-9_-]+\.(jpe?g|png|webp)$/i', $name)) {
    http_response_code(400);
    exit;
}

$source = __DIR__ . "/../uploads/$name";
if (!is_file($source)) {
    http_response_code(404);
    exit;
}

$thumbDir = __DIR__ . "/../uploads/thumbs";
$thumb = "$thumbDir/$name.jpg";

if (!is_file($thumb) || filemtime($thumb) < filemtime($source)) {
    if (!make_thumb($source, $thumb, 480)) {
        header("Location: ../uploads/$name", true, 302);
        exit;
    }
}

header("Content-Type: image/jpeg");
header("Content-Length: " . filesize($thumb));
header("Cache-Control: public, max-age=31536000, immutable");
readfile($thumb);

function make_thumb(string $source, string $target, int $max): bool
{
    if (!function_exists('imagecreatetruecolor')) return false;
    $info = @getimagesize($source);
    // very large originals could run out of memory while decoding
    if (!$info || $info[0] * $info[1] > 25000000) return false;

    $loaders = [IMAGETYPE_JPEG => 'imagecreatefromjpeg', IMAGETYPE_PNG => 'imagecreatefrompng', IMAGETYPE_WEBP => 'imagecreatefromwebp'];
    $load = $loaders[$info[2]] ?? null;
    if (!$load || !function_exists($load)) return false;
    $image = @$load($source);
    if (!$image) return false;

    // phone photos store their rotation separately; apply it or the copy comes out sideways
    if ($info[2] === IMAGETYPE_JPEG && function_exists('exif_read_data')) {
        $turn = [3 => 180, 6 => -90, 8 => 90][@exif_read_data($source)['Orientation'] ?? 0] ?? 0;
        if ($turn) $image = imagerotate($image, $turn, 0);
    }

    $w = imagesx($image);
    $h = imagesy($image);
    $scale = min(1, $max / max($w, $h));
    $tw = max(1, (int) round($w * $scale));
    $th = max(1, (int) round($h * $scale));

    $small = imagecreatetruecolor($tw, $th);
    imagefill($small, 0, 0, imagecolorallocate($small, 255, 255, 255)); // for transparent PNGs
    imagecopyresampled($small, $image, 0, 0, 0, 0, $tw, $th, $w, $h);

    if (!is_dir(dirname($target))) @mkdir(dirname($target), 0755, true);
    // write then rename, so a visitor never gets a half-written file
    $temp = $target . '.' . bin2hex(random_bytes(4));
    if (!@imagejpeg($small, $temp, 78)) return false;
    return @rename($temp, $target);
}
