<?php
require_once __DIR__ . "/../config/cors.php";
require_once __DIR__ . "/../config/db.php";
require_once __DIR__ . "/../helpers/crud.php";
require_once __DIR__ . "/../helpers/auth.php";

// Extra read: GET ?orderKey=... returns only that order's line items — used by
// customer order-success/track pages, so it stays public.
if ($_SERVER['REQUEST_METHOD'] === 'GET' && !empty($_GET['orderKey'])) {
    $stmt = $pdo->prepare("SELECT * FROM orderitems WHERE OrderKeyRef = ?");
    $stmt->execute([$_GET['orderKey']]);
    send($stmt->fetchAll());
}

// A bare GET (every line item, across every customer's orders) is for admin
// reporting only.
if ($_SERVER['REQUEST_METHOD'] === 'GET' && empty($_GET['orderKey']) && empty($_GET['key'])) {
    require_admin($pdo);
}

$columns = ["OrderKeyRef", "ProductKeyRef", "ProductName", "ProductImagePath", "Qty", "Price"];

// Adding a line item to an order also takes that quantity out of stock. Both
// happen in one transaction, so one can't be saved without the other.
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = json_input();
    $qty = (int) ($body["Qty"] ?? 0);
    if (empty($body["OrderKeyRef"]) || empty($body["ProductKeyRef"]) || $qty < 1) {
        fail("OrderKeyRef, ProductKeyRef and a positive Qty are required");
    }

    $pdo->beginTransaction();

    $id = new_key();
    $values = [$id];
    foreach ($columns as $c) {
        $values[] = $body[$c] ?? null;
    }
    $pdo->prepare(
        "INSERT INTO orderitems (OrderItemkey, " . implode(", ", $columns) . ")
         VALUES (?, ?, ?, ?, ?, ?, ?)"
    )->execute($values);

    deduct_stock($pdo, $body["ProductKeyRef"], $body["VariantLabel"] ?? null, $qty);

    $pdo->commit();

    $fetch = $pdo->prepare("SELECT * FROM orderitems WHERE OrderItemkey = ?");
    $fetch->execute([$id]);
    send($fetch->fetch(), 201);
}

handle_crud($pdo, "orderitems", "OrderItemkey", $columns);

// Stock never goes below 0. For a product with options, the chosen option's
// stock is reduced and the product total is recalculated from all options.
function deduct_stock(PDO $pdo, string $productKey, ?string $variantLabel, int $qty): void {
    // FOR UPDATE: two customers buying at the same moment are counted one after the other.
    $stmt = $pdo->prepare("SELECT Stock, Variants FROM products WHERE Productkey = ? FOR UPDATE");
    $stmt->execute([$productKey]);
    $product = $stmt->fetch();
    if (!$product) return;

    $variants = json_decode($product["Variants"] ?? "", true);

    if (is_array($variants) && count($variants) > 0) {
        $total = 0;
        foreach ($variants as &$v) {
            if ($variantLabel !== null && (string) ($v["label"] ?? "") === $variantLabel) {
                $v["stock"] = max(0, (int) ($v["stock"] ?? 0) - $qty);
            }
            $total += (int) ($v["stock"] ?? 0);
        }
        unset($v);
        $pdo->prepare("UPDATE products SET Variants = ?, Stock = ?, ModifiedOn = NOW() WHERE Productkey = ?")
            ->execute([json_encode($variants, JSON_UNESCAPED_UNICODE), $total, $productKey]);
        return;
    }

    $pdo->prepare("UPDATE products SET Stock = GREATEST(Stock - ?, 0), ModifiedOn = NOW() WHERE Productkey = ?")
        ->execute([$qty, $productKey]);
}
