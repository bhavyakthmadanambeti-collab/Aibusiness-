import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

void main() {
  runApp(const VyapaarOsMobileApp());
}

class VyapaarConfig {
  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3000',
  );
  static const String defaultMerchantUpiId = '9030957387@axl';
  static const String defaultMerchantName = 'VyapaarOS';
  static const Color winePrimary = Color(0xFF681B32);
  static const Color creamBg = Color(0xFFFDFBF7);
  static const Color darkBg = Color(0xFF120D0F);
}

final NumberFormat _inrFormat = NumberFormat.currency(
  locale: 'en_IN',
  symbol: '₹',
  decimalDigits: 0,
);

String formatInr(dynamic val) {
  final num n = val is num ? val : (num.tryParse(val?.toString() ?? '0') ?? 0);
  return _inrFormat.format(n);
}

enum AppPortalMode { customerStore, ownerPortal }

class VyapaarOsMobileApp extends StatefulWidget {
  const VyapaarOsMobileApp({super.key});

  @override
  State<VyapaarOsMobileApp> createState() => _VyapaarOsMobileAppState();
}

class _VyapaarOsMobileAppState extends State<VyapaarOsMobileApp> {
  ThemeMode _themeMode = ThemeMode.light;
  AppPortalMode _mode = AppPortalMode.customerStore;

  String? _ownerToken;
  Map<String, dynamic>? _ownerProfile;
  String _merchantUpiId = VyapaarConfig.defaultMerchantUpiId;

  void _toggleTheme() {
    setState(() {
      _themeMode =
          _themeMode == ThemeMode.light ? ThemeMode.dark : ThemeMode.light;
    });
  }

  void _switchMode(AppPortalMode next) {
    setState(() => _mode = next);
  }

  void _onOwnerAuthenticated(
    String token,
    Map<String, dynamic> owner,
    String merchantUpiId,
  ) {
    setState(() {
      _ownerToken = token;
      _ownerProfile = owner;
      _merchantUpiId = merchantUpiId;
      _mode = AppPortalMode.ownerPortal;
    });
  }

  Future<void> _logoutOwner() async {
    final tok = _ownerToken;
    if (tok != null) {
      try {
        await http.post(
          Uri.parse('${VyapaarConfig.apiBaseUrl}/api/owner/logout'),
          headers: {'Authorization': 'Bearer $tok'},
        );
      } catch (_) {}
    }
    if (mounted) {
      setState(() {
        _ownerToken = null;
        _ownerProfile = null;
        _mode = AppPortalMode.customerStore;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'VyapaarOS',
      debugShowCheckedModeBanner: false,
      themeMode: _themeMode,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: VyapaarConfig.winePrimary,
          primary: VyapaarConfig.winePrimary,
          surface: VyapaarConfig.creamBg,
        ),
        scaffoldBackgroundColor: VyapaarConfig.creamBg,
      ),
      darkTheme: ThemeData(
        useMaterial3: true,
        brightness: Brightness.dark,
        colorScheme: ColorScheme.fromSeed(
          brightness: Brightness.dark,
          seedColor: VyapaarConfig.winePrimary,
          primary: const Color(0xFFF3B7C7),
          surface: VyapaarConfig.darkBg,
        ),
        scaffoldBackgroundColor: VyapaarConfig.darkBg,
      ),
      home: _mode == AppPortalMode.customerStore
          ? CustomerStorefrontShell(
              onToggleTheme: _toggleTheme,
              onOpenOwnerPortal: () => _switchMode(AppPortalMode.ownerPortal),
            )
          : (_ownerToken == null
              ? OwnerLoginScreen(
                  onSuccess: _onOwnerAuthenticated,
                  onBackToStore: () => _switchMode(AppPortalMode.customerStore),
                )
              : OwnerPortalShell(
                  token: _ownerToken!,
                  owner: _ownerProfile!,
                  merchantUpiId: _merchantUpiId,
                  onOwnerUpdated: (tok, prof) {
                    setState(() {
                      _ownerToken = tok;
                      _ownerProfile = prof;
                    });
                  },
                  onToggleTheme: _toggleTheme,
                  onBackToStore: () => _switchMode(AppPortalMode.customerStore),
                  onLogout: _logoutOwner,
                )),
    );
  }
}

// ============================================================================
// CUSTOMER STOREFRONT SHELL (CATALOG, CART, CHECKOUT, UPI INTENT, TRACKING)
// ============================================================================
class CustomerStorefrontShell extends StatefulWidget {
  final VoidCallback onToggleTheme;
  final VoidCallback onOpenOwnerPortal;

  const CustomerStorefrontShell({
    super.key,
    required this.onToggleTheme,
    required this.onOpenOwnerPortal,
  });

  @override
  State<CustomerStorefrontShell> createState() =>
      _CustomerStorefrontShellState();
}

class _CustomerStorefrontShellState extends State<CustomerStorefrontShell> {
  int _tab = 0; // 0 = Shop, 1 = Track Order
  String _storeName = 'VyapaarOS Store';
  String _merchantUpiId = VyapaarConfig.defaultMerchantUpiId;
  List<Map<String, dynamic>> _products = [];
  bool _loading = true;
  String? _error;

  String _search = '';
  String _category = 'All';
  final Map<int, int> _cartQty = {};
  final Map<int, Map<String, dynamic>> _productById = {};

  static const List<String> _categories = [
    'All',
    'Jewellery',
    'Clothing',
    'Electronics',
    'Grocery',
    'Wholesale',
  ];

  // Order Tracker state
  final _trackOrderCtrl = TextEditingController();
  final _trackPhoneCtrl = TextEditingController();
  Map<String, dynamic>? _trackedData;
  String? _trackError;
  bool _trackLoading = false;

  @override
  void initState() {
    super.initState();
    _loadCatalog();
  }

  Future<void> _loadCatalog() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final params = <String, String>{};
      if (_search.trim().isNotEmpty) params['q'] = _search.trim();
      if (_category != 'All') params['category'] = _category;
      final uri = Uri.parse('${VyapaarConfig.apiBaseUrl}/api/storefront/catalog')
          .replace(queryParameters: params.isEmpty ? null : params);
      final res = await http.get(uri);
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode != 200) {
        throw Exception(data['error'] ?? 'Could not load storefront catalog.');
      }
      final list = ((data['products'] as List<dynamic>?) ?? [])
          .cast<Map<String, dynamic>>();
      if (mounted) {
        setState(() {
          _storeName = (data['storeName'] ?? 'VyapaarOS Store').toString();
          _merchantUpiId =
              (data['merchantUpiId'] ?? VyapaarConfig.defaultMerchantUpiId)
                  .toString();
          _products = list;
          for (final p in list) {
            _productById[p['id'] as int] = p;
          }
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  int get _totalCartCount =>
      _cartQty.values.fold<int>(0, (sum, q) => sum + q);

  double get _cartSubtotal {
    double sum = 0;
    _cartQty.forEach((id, qty) {
      final p = _productById[id];
      if (p != null) {
        sum += ((p['priceInr'] as num?)?.toDouble() ?? 0) * qty;
      }
    });
    return sum;
  }

  double get _cartGst {
    double gst = 0;
    _cartQty.forEach((id, qty) {
      final p = _productById[id];
      if (p != null) {
        final rate = p['category'] == 'Jewellery' ? 0.03 : 0.05;
        final line = ((p['priceInr'] as num?)?.toDouble() ?? 0) * qty;
        gst += (line * rate).roundToDouble();
      }
    });
    return gst;
  }

  void _addToCart(Map<String, dynamic> prod) {
    final id = prod['id'] as int;
    final stock = (prod['stockQuantity'] as num?)?.toInt() ?? 0;
    final current = _cartQty[id] ?? 0;
    if (current >= stock) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Maximum available stock reached.')),
      );
      return;
    }
    setState(() => _cartQty[id] = current + 1);
  }

  void _openCartSheet() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _CartCheckoutSheet(
        cartQty: Map<int, int>.from(_cartQty),
        productById: _productById,
        subtotal: _cartSubtotal,
        gst: _cartGst,
        merchantUpiId: _merchantUpiId,
        onUpdateQty: (id, delta) {
          setState(() {
            final next = (_cartQty[id] ?? 0) + delta;
            if (next <= 0) {
              _cartQty.remove(id);
            } else {
              final stock =
                  (_productById[id]?['stockQuantity'] as num?)?.toInt() ?? 0;
              if (next <= stock) _cartQty[id] = next;
            }
          });
        },
        onOrderCreated: (placed) {
          Navigator.of(ctx).pop();
          setState(() => _cartQty.clear());
          _loadCatalog();
          _showUpiPaymentModal(placed);
        },
      ),
    );
  }

  Future<void> _showUpiPaymentModal(Map<String, dynamic> placed) async {
    await showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => _UpiPaymentDialog(placedOrder: placed),
    );
  }

  Future<void> _lookupOrder() async {
    final orderNum = _trackOrderCtrl.text.trim();
    final phone = _trackPhoneCtrl.text.trim();
    if (orderNum.isEmpty || phone.length < 6) {
      setState(() => _trackError = 'Enter Order Number and Phone Number.');
      return;
    }
    setState(() {
      _trackLoading = true;
      _trackError = null;
      _trackedData = null;
    });
    try {
      final uri = Uri.parse(
        '${VyapaarConfig.apiBaseUrl}/api/storefront/orders/track',
      ).replace(queryParameters: {'orderNumber': orderNum, 'phone': phone});
      final res = await http.get(uri);
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode != 200) {
        throw Exception(data['error'] ?? 'Order not found.');
      }
      setState(() => _trackedData = data);
    } catch (e) {
      setState(
        () => _trackError = e.toString().replaceFirst('Exception: ', ''),
      );
    } finally {
      if (mounted) setState(() => _trackLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _storeName,
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
            ),
            Text(
              'UPI: $_merchantUpiId',
              style: const TextStyle(fontSize: 11),
            ),
          ],
        ),
        actions: [
          TextButton.icon(
            onPressed: widget.onOpenOwnerPortal,
            icon: const Icon(Icons.lock_outline, size: 16),
            label: const Text('Owner'),
          ),
          IconButton(
            onPressed: widget.onToggleTheme,
            icon: const Icon(Icons.brightness_6_outlined),
          ),
        ],
      ),
      body: _tab == 0 ? _buildShopView() : _buildTrackView(),
      floatingActionButton: _tab == 0 && _totalCartCount > 0
          ? FloatingActionButton.extended(
              backgroundColor: VyapaarConfig.winePrimary,
              foregroundColor: Colors.white,
              onPressed: _openCartSheet,
              icon: const Icon(Icons.shopping_bag_outlined),
              label: Text(
                'Cart ($_totalCartCount) · ${formatInr(_cartSubtotal + _cartGst)}',
              ),
            )
          : null,
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.storefront_outlined),
            label: 'Shop',
          ),
          NavigationDestination(
            icon: Icon(Icons.local_shipping_outlined),
            label: 'Track Order',
          ),
        ],
      ),
    );
  }

  Widget _buildShopView() {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: TextField(
            decoration: const InputDecoration(
              hintText: 'Search products or SKU...',
              prefixIcon: Icon(Icons.search),
              border: OutlineInputBorder(),
              isDense: true,
            ),
            onChanged: (v) {
              _search = v;
              _loadCatalog();
            },
          ),
        ),
        SizedBox(
          height: 44,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            itemCount: _categories.length,
            separatorBuilder: (_, __) => const SizedBox(width: 8),
            itemBuilder: (_, idx) {
              final cat = _categories[idx];
              final selected = _category == cat;
              return ChoiceChip(
                label: Text(cat),
                selected: selected,
                onSelected: (_) {
                  setState(() => _category = cat);
                  _loadCatalog();
                },
              );
            },
          ),
        ),
        const SizedBox(height: 8),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.all(16),
            child: Text(_error!, style: const TextStyle(color: Colors.red)),
          ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : RefreshIndicator(
                  onRefresh: _loadCatalog,
                  child: ListView.builder(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 90),
                    itemCount: _products.length,
                    itemBuilder: (_, i) {
                      final p = _products[i];
                      final stock = (p['stockQuantity'] as num?)?.toInt() ?? 0;
                      final qtyInCart = _cartQty[p['id']] ?? 0;
                      return Card(
                        margin: const EdgeInsets.only(bottom: 12),
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Expanded(
                                    child: Text(
                                      '${p['name']}',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 16,
                                      ),
                                    ),
                                  ),
                                  Text(
                                    formatInr(p['priceInr']),
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 16,
                                      color: VyapaarConfig.winePrimary,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Text(
                                '${p['category']} · ${p['sku']} · Stock: $stock',
                                style: const TextStyle(fontSize: 12),
                              ),
                              if ((p['description'] ?? '').toString().isNotEmpty)
                                Padding(
                                  padding: const EdgeInsets.only(top: 6),
                                  child: Text(
                                    '${p['description']}',
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 13),
                                  ),
                                ),
                              const SizedBox(height: 10),
                              Align(
                                alignment: Alignment.centerRight,
                                child: FilledButton.icon(
                                  style: FilledButton.styleFrom(
                                    backgroundColor: VyapaarConfig.winePrimary,
                                  ),
                                  onPressed:
                                      stock <= 0 ? null : () => _addToCart(p),
                                  icon: const Icon(Icons.add_shopping_cart,
                                      size: 16),
                                  label: Text(
                                    stock <= 0
                                        ? 'Out of Stock'
                                        : (qtyInCart > 0
                                            ? 'Add More ($qtyInCart in cart)'
                                            : 'Add to Cart'),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
        ),
      ],
    );
  }

  Widget _buildTrackView() {
    final ord = _trackedData?['order'] as Map<String, dynamic>?;
    final upi = _trackedData?['upiPayment'] as Map<String, dynamic>?;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text(
          'Track Order & UPI Verification',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 6),
        const Text(
          'Payments remain Pending until confirmed by webhook or merchant reconciliation.',
          style: TextStyle(fontSize: 12),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _trackOrderCtrl,
          decoration: const InputDecoration(
            labelText: 'Order Number (e.g. VYP-2026-...)',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _trackPhoneCtrl,
          keyboardType: TextInputType.phone,
          decoration: const InputDecoration(
            labelText: 'Registered Phone Number',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 12),
        FilledButton(
          style: FilledButton.styleFrom(
            backgroundColor: VyapaarConfig.winePrimary,
          ),
          onPressed: _trackLoading ? null : _lookupOrder,
          child: Text(_trackLoading ? 'Checking...' : 'Check Status'),
        ),
        if (_trackError != null)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child:
                Text(_trackError!, style: const TextStyle(color: Colors.red)),
          ),
        if (ord != null) ...[
          const SizedBox(height: 20),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Order ${ord['orderNumber']}',
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 17,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text('Order Status: ${ord['status']}'),
                  Text('Payment Status: ${ord['paymentStatus']}'),
                  Text('Total Payable: ${formatInr(ord['totalInr'])}'),
                  Text('Delivery Address: ${ord['deliveryAddress']}'),
                  if (upi != null) ...[
                    const Divider(height: 20),
                    Text('Merchant UPI ID: ${upi['merchantUpiId']}'),
                    if ((upi['utrReference'] ?? '').toString().isNotEmpty)
                      Text('Verified UTR: ${upi['utrReference']}'),
                    if ((upi['customerSubmittedUtr'] ?? '').toString().isNotEmpty)
                      Text('Submitted UTR: ${upi['customerSubmittedUtr']}'),
                    if (upi['paymentStatus'] == 'pending') ...[
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        onPressed: () {
                          _showUpiPaymentModal({
                            'order': ord,
                            'upiPayment': upi,
                          });
                        },
                        icon: const Icon(Icons.account_balance_wallet_outlined),
                        label: const Text('Pay Pending Amount via UPI App'),
                      ),
                    ],
                  ],
                ],
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class _CartCheckoutSheet extends StatefulWidget {
  final Map<int, int> cartQty;
  final Map<int, Map<String, dynamic>> productById;
  final double subtotal;
  final double gst;
  final String merchantUpiId;
  final void Function(int id, int delta) onUpdateQty;
  final void Function(Map<String, dynamic> placed) onOrderCreated;

  const _CartCheckoutSheet({
    required this.cartQty,
    required this.productById,
    required this.subtotal,
    required this.gst,
    required this.merchantUpiId,
    required this.onUpdateQty,
    required this.onOrderCreated,
  });

  @override
  State<_CartCheckoutSheet> createState() => _CartCheckoutSheetState();
}

class _CartCheckoutSheetState extends State<_CartCheckoutSheet> {
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  bool _submitting = false;
  String? _error;

  Future<void> _placeOrder() async {
    if (_nameCtrl.text.trim().length < 2 ||
        _phoneCtrl.text.trim().length < 8 ||
        _addressCtrl.text.trim().length < 6) {
      setState(() => _error = 'Enter full name, phone number, and delivery address.');
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final items = widget.cartQty.entries
          .map((e) => {'productId': e.key, 'quantity': e.value})
          .toList();
      final res = await http.post(
        Uri.parse('${VyapaarConfig.apiBaseUrl}/api/storefront/orders'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'customerName': _nameCtrl.text.trim(),
          'customerPhone': _phoneCtrl.text.trim(),
          'customerEmail': _emailCtrl.text.trim(),
          'deliveryAddress': _addressCtrl.text.trim(),
          'items': items,
        }),
      );
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode != 201 && res.statusCode != 200) {
        throw Exception(data['error'] ?? 'Checkout failed.');
      }
      widget.onOrderCreated(data);
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final total = widget.subtotal + widget.gst;
    return Padding(
      padding: EdgeInsets.only(
        left: 16,
        right: 16,
        top: 16,
        bottom: MediaQuery.of(context).viewInsets.bottom + 16,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Checkout & UPI Payment',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            Text(
              'Payable to ${VyapaarConfig.defaultMerchantName} (${widget.merchantUpiId}): ${formatInr(total)} (incl. GST ${formatInr(widget.gst)})',
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 12),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Text(_error!, style: const TextStyle(color: Colors.red)),
              ),
            TextField(
              controller: _nameCtrl,
              decoration: const InputDecoration(
                labelText: 'Full Name *',
                border: OutlineInputBorder(),
                isDense: true,
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _phoneCtrl,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(
                labelText: 'Mobile Number *',
                border: OutlineInputBorder(),
                isDense: true,
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _emailCtrl,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(
                labelText: 'Email (Optional)',
                border: OutlineInputBorder(),
                isDense: true,
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _addressCtrl,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Delivery Address *',
                border: OutlineInputBorder(),
                isDense: true,
              ),
            ),
            const SizedBox(height: 14),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: VyapaarConfig.winePrimary,
                padding: const EdgeInsets.symmetric(vertical: 14),
              ),
              onPressed: _submitting ? null : _placeOrder,
              child: Text(
                _submitting
                    ? 'Creating UPI Request...'
                    : 'Place Order & Pay ${formatInr(total)} via UPI',
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _UpiPaymentDialog extends StatefulWidget {
  final Map<String, dynamic> placedOrder;
  const _UpiPaymentDialog({required this.placedOrder});

  @override
  State<_UpiPaymentDialog> createState() => _UpiPaymentDialogState();
}

class _UpiPaymentDialogState extends State<_UpiPaymentDialog> {
  final _utrCtrl = TextEditingController();
  String? _statusMsg;
  bool _submittingUtr = false;

  Future<void> _launchUpiApp() async {
    final upi = widget.placedOrder['upiPayment'] as Map<String, dynamic>;
    final uri = Uri.parse(upi['upiIntentUri'].toString());
    final launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!launched && mounted) {
      setState(() {
        _statusMsg =
            'No UPI app responded automatically. Copy ${upi['merchantUpiId']} and pay in Google Pay / PhonePe / Paytm / BHIM.';
      });
    } else if (mounted) {
      setState(() {
        _statusMsg =
            'UPI app opened. Complete the transfer and submit your 12-digit UTR below for verification. Status remains Pending until confirmed.';
      });
    }
  }

  Future<void> _submitUtr() async {
    final order = widget.placedOrder['order'] as Map<String, dynamic>;
    final utr = _utrCtrl.text.trim();
    if (utr.length < 8) {
      setState(() => _statusMsg = 'Enter a valid 8-32 character UPI UTR ID.');
      return;
    }
    setState(() => _submittingUtr = true);
    try {
      final res = await http.post(
        Uri.parse(
          '${VyapaarConfig.apiBaseUrl}/api/storefront/orders/${Uri.encodeComponent(order['orderNumber'].toString())}/utr',
        ),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'phone': (order['customerPhone'] ?? '').toString(),
          'utrReference': utr,
        }),
      );
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode != 200) {
        throw Exception(data['error'] ?? 'Could not submit UTR.');
      }
      setState(() => _statusMsg = data['message'].toString());
    } catch (e) {
      setState(
        () => _statusMsg = e.toString().replaceFirst('Exception: ', ''),
      );
    } finally {
      if (mounted) setState(() => _submittingUtr = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ord = widget.placedOrder['order'] as Map<String, dynamic>;
    final upi = widget.placedOrder['upiPayment'] as Map<String, dynamic>;
    return AlertDialog(
      title: Text('UPI Payment · ${ord['orderNumber']}'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Merchant: ${upi['merchantName']}'),
            SelectableText('Merchant UPI ID: ${upi['merchantUpiId']}'),
            Text('Amount: ${formatInr(upi['amountInr'])} (${upi['currency']})'),
            Text('Note: ${upi['transactionNote']}'),
            Text('Status: ${upi['paymentStatus']} (Pending Verification)'),
            const SizedBox(height: 12),
            FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: VyapaarConfig.winePrimary,
              ),
              onPressed: _launchUpiApp,
              icon: const Icon(Icons.open_in_new),
              label: const Text('Open UPI App (GPay / PhonePe / Paytm)'),
            ),
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: () {
                Clipboard.setData(
                  ClipboardData(text: upi['merchantUpiId'].toString()),
                );
                setState(
                  () => _statusMsg = 'Copied ${upi['merchantUpiId']} to clipboard.',
                );
              },
              icon: const Icon(Icons.copy),
              label: const Text('Copy Merchant UPI ID'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _utrCtrl,
              decoration: const InputDecoration(
                labelText: 'UTR / UPI Reference ID (after paying)',
                border: OutlineInputBorder(),
                isDense: true,
              ),
            ),
            const SizedBox(height: 8),
            ElevatedButton(
              onPressed: _submittingUtr ? null : _submitUtr,
              child: Text(
                _submittingUtr ? 'Submitting...' : 'Submit UTR for Verification',
              ),
            ),
            if (_statusMsg != null)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Text(_statusMsg!, style: const TextStyle(fontSize: 12)),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Close'),
        ),
      ],
    );
  }
}

// ============================================================================
// PROTECTED OWNER PORTAL (LOGIN + FINANCIALS + PAYMENTS + PRODUCTS + ORDERS)
// ============================================================================
class OwnerLoginScreen extends StatefulWidget {
  final void Function(
    String token,
    Map<String, dynamic> owner,
    String merchantUpiId,
  ) onSuccess;
  final VoidCallback onBackToStore;

  const OwnerLoginScreen({
    super.key,
    required this.onSuccess,
    required this.onBackToStore,
  });

  @override
  State<OwnerLoginScreen> createState() => _OwnerLoginScreenState();
}

class _OwnerLoginScreenState extends State<OwnerLoginScreen> {
  final _userCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  bool _loading = false;
  String? _error;

  Future<void> _submit() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await http.post(
        Uri.parse('${VyapaarConfig.apiBaseUrl}/api/owner/login'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'username': _userCtrl.text.trim(),
          'password': _passCtrl.text,
        }),
      );
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode != 200) {
        throw Exception(data['error'] ?? 'Owner authentication failed.');
      }
      widget.onSuccess(
        data['token'] as String,
        data['owner'] as Map<String, dynamic>,
        (data['merchantUpiId'] ?? VyapaarConfig.defaultMerchantUpiId).toString(),
      );
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Owner Portal Sign In'),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: widget.onBackToStore,
        ),
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'VyapaarOS Owner',
                  style: TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.bold,
                    color: VyapaarConfig.winePrimary,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Protected access for website sales, UPI payment verification, catalog & order control.',
                ),
                const SizedBox(height: 20),
                if (_error != null)
                  Container(
                    padding: const EdgeInsets.all(12),
                    margin: const EdgeInsets.only(bottom: 14),
                    decoration: BoxDecoration(
                      color: Colors.red.shade50,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child:
                        Text(_error!, style: TextStyle(color: Colors.red.shade800)),
                  ),
                TextField(
                  controller: _userCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Owner Username',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: _passCtrl,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'Password',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 20),
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: VyapaarConfig.winePrimary,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                  ),
                  onPressed: _loading ? null : _submit,
                  child: Text(_loading ? 'Verifying...' : 'Sign In as Owner'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class OwnerPortalShell extends StatefulWidget {
  final String token;
  final Map<String, dynamic> owner;
  final String merchantUpiId;
  final void Function(String token, Map<String, dynamic> owner) onOwnerUpdated;
  final VoidCallback onToggleTheme;
  final VoidCallback onBackToStore;
  final VoidCallback onLogout;

  const OwnerPortalShell({
    super.key,
    required this.token,
    required this.owner,
    required this.merchantUpiId,
    required this.onOwnerUpdated,
    required this.onToggleTheme,
    required this.onBackToStore,
    required this.onLogout,
  });

  @override
  State<OwnerPortalShell> createState() => _OwnerPortalShellState();
}

class _OwnerPortalShellState extends State<OwnerPortalShell> {
  int _tab = 0; // 0: Dashboard, 1: Payments, 2: Products, 3: Orders & Account
  bool _loading = true;
  String? _error;

  Map<String, dynamic>? _dashboard;
  List<Map<String, dynamic>> _payments = [];
  List<Map<String, dynamic>> _products = [];
  List<Map<String, dynamic>> _orders = [];

  @override
  void initState() {
    super.initState();
    _fetchAll();
  }

  Future<void> _fetchAll() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final headers = {'Authorization': 'Bearer ${widget.token}'};
    try {
      final results = await Future.wait([
        http.get(Uri.parse('${VyapaarConfig.apiBaseUrl}/api/owner/dashboard'),
            headers: headers),
        http.get(Uri.parse('${VyapaarConfig.apiBaseUrl}/api/owner/payments'),
            headers: headers),
        http.get(Uri.parse('${VyapaarConfig.apiBaseUrl}/api/owner/products'),
            headers: headers),
        http.get(Uri.parse('${VyapaarConfig.apiBaseUrl}/api/owner/orders'),
            headers: headers),
      ]);
      if (mounted) {
        setState(() {
          _dashboard = jsonDecode(results[0].body) as Map<String, dynamic>;
          _payments =
              ((jsonDecode(results[1].body)['payments'] as List<dynamic>?) ??
                      [])
                  .cast<Map<String, dynamic>>();
          _products =
              ((jsonDecode(results[2].body)['products'] as List<dynamic>?) ??
                      [])
                  .cast<Map<String, dynamic>>();
          _orders =
              ((jsonDecode(results[3].body)['orders'] as List<dynamic>?) ?? [])
                  .cast<Map<String, dynamic>>();
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _verifyPaymentDialog(Map<String, dynamic> p) async {
    final utrCtrl =
        TextEditingController(text: (p['customerSubmittedUtr'] ?? '').toString());
    String? dialogErr;
    await showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: Text('Verify ${p['orderNumber']}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Customer: ${p['customerName']} (${p['customerPhone']})'),
              Text('Amount: ${formatInr(p['amountInr'])} to ${p['merchantUpiId']}'),
              const SizedBox(height: 10),
              TextField(
                controller: utrCtrl,
                decoration: const InputDecoration(
                  labelText: 'Bank UTR Reference (Required to Mark Paid)',
                  border: OutlineInputBorder(),
                ),
              ),
              if (dialogErr != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(dialogErr!,
                      style: const TextStyle(color: Colors.red, fontSize: 12)),
                ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () async {
                final res = await http.post(
                  Uri.parse(
                    '${VyapaarConfig.apiBaseUrl}/api/owner/payments/${p['id']}/verify',
                  ),
                  headers: {
                    'Authorization': 'Bearer ${widget.token}',
                    'Content-Type': 'application/json',
                  },
                  body: jsonEncode({'action': 'mark_failed'}),
                );
                if (res.statusCode == 200) {
                  if (ctx.mounted) Navigator.of(ctx).pop();
                  _fetchAll();
                } else {
                  final d = jsonDecode(res.body);
                  setModalState(() => dialogErr = d['error']?.toString());
                }
              },
              child: const Text('Mark Failed',
                  style: TextStyle(color: Colors.red)),
            ),
            FilledButton(
              style: FilledButton.styleFrom(
                  backgroundColor: VyapaarConfig.winePrimary),
              onPressed: () async {
                final res = await http.post(
                  Uri.parse(
                    '${VyapaarConfig.apiBaseUrl}/api/owner/payments/${p['id']}/verify',
                  ),
                  headers: {
                    'Authorization': 'Bearer ${widget.token}',
                    'Content-Type': 'application/json',
                  },
                  body: jsonEncode({
                    'action': 'mark_paid',
                    'utrReference': utrCtrl.text.trim(),
                  }),
                );
                if (res.statusCode == 200) {
                  if (ctx.mounted) Navigator.of(ctx).pop();
                  _fetchAll();
                } else {
                  final d = jsonDecode(res.body);
                  setModalState(() => dialogErr = d['error']?.toString());
                }
              },
              child: const Text('Confirm Paid'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final metrics = (_dashboard?['metrics'] as Map<String, dynamic>?) ?? {};
    final mustChange = widget.owner['mustChangePassword'] == true;
    return Scaffold(
      appBar: AppBar(
        title: Text('Owner · ${widget.merchantUpiId}'),
        actions: [
          TextButton(
            onPressed: widget.onBackToStore,
            child: const Text('Store'),
          ),
          IconButton(
            onPressed: widget.onToggleTheme,
            icon: const Icon(Icons.brightness_6_outlined),
          ),
          IconButton(
            onPressed: widget.onLogout,
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                if (mustChange)
                  MaterialBanner(
                    content: const Text(
                      'Temporary owner password active. Update credentials before production.',
                    ),
                    actions: [
                      TextButton(
                        onPressed: () => setState(() => _tab = 3),
                        child: const Text('Update'),
                      ),
                    ],
                  ),
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: Text(_error!,
                        style: const TextStyle(color: Colors.red)),
                  ),
                Expanded(
                  child: IndexedStack(
                    index: _tab,
                    children: [
                      RefreshIndicator(
                        onRefresh: _fetchAll,
                        child: ListView(
                          padding: const EdgeInsets.all(16),
                          children: [
                            _KpiTile('Total Website Sales',
                                formatInr(metrics['totalWebsiteSalesInr'] ?? 0)),
                            _KpiTile('Received Payments (Paid)',
                                formatInr(metrics['totalReceivedPaymentsInr'] ?? 0)),
                            _KpiTile('Pending Verification',
                                formatInr(metrics['pendingPaymentsInr'] ?? 0)),
                            _KpiTile(
                              'Failed & Refunded',
                              formatInr((metrics['failedPaymentsInr'] ?? 0) +
                                  (metrics['refundedPaymentsInr'] ?? 0)),
                            ),
                            _KpiTile('Daily Revenue (24h)',
                                formatInr(metrics['dailyRevenueInr'] ?? 0)),
                            _KpiTile('Monthly Revenue (30d)',
                                formatInr(metrics['monthlyRevenueInr'] ?? 0)),
                            _KpiTile('Annual Revenue (12m)',
                                formatInr(metrics['annualRevenueInr'] ?? 0)),
                            _KpiTile(
                              'Customers / Orders / Products',
                              '${metrics['totalCustomers'] ?? 0} / ${metrics['totalOrders'] ?? 0} / ${metrics['totalProducts'] ?? 0}',
                            ),
                          ],
                        ),
                      ),
                      RefreshIndicator(
                        onRefresh: _fetchAll,
                        child: ListView.builder(
                          padding: const EdgeInsets.all(16),
                          itemCount: _payments.length,
                          itemBuilder: (_, i) {
                            final p = _payments[i];
                            return Card(
                              child: ListTile(
                                title: Text(
                                    '${p['orderNumber']} · ${formatInr(p['amountInr'])}'),
                                subtitle: Text(
                                  '${p['customerName']} (${p['customerPhone']})\n'
                                  'Status: ${p['paymentStatus']} · UTR: ${p['utrReference'] ?? p['customerSubmittedUtr'] ?? 'Awaiting'}',
                                ),
                                isThreeLine: true,
                                trailing: (p['paymentStatus'] == 'pending' ||
                                        p['paymentStatus'] == 'failed')
                                    ? FilledButton(
                                        style: FilledButton.styleFrom(
                                            backgroundColor:
                                                VyapaarConfig.winePrimary),
                                        onPressed: () =>
                                            _verifyPaymentDialog(p),
                                        child: const Text('Verify'),
                                      )
                                    : Text(
                                        '${p['paymentStatus']}'.toUpperCase(),
                                        style: const TextStyle(
                                            fontWeight: FontWeight.bold),
                                      ),
                              ),
                            );
                          },
                        ),
                      ),
                      RefreshIndicator(
                        onRefresh: _fetchAll,
                        child: ListView.builder(
                          padding: const EdgeInsets.all(16),
                          itemCount: _products.length,
                          itemBuilder: (_, i) {
                            final prod = _products[i];
                            return Card(
                              child: ListTile(
                                title: Text('${prod['name']}'),
                                subtitle: Text(
                                    '${prod['sku']} · Stock ${prod['stockQuantity']} · Storefront: ${prod['isAvailableOnStorefront']}'),
                                trailing: Text(formatInr(prod['priceInr'])),
                              ),
                            );
                          },
                        ),
                      ),
                      ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          const Text(
                            'Orders & Account',
                            style: TextStyle(
                                fontSize: 18, fontWeight: FontWeight.bold),
                          ),
                          const SizedBox(height: 12),
                          for (final ord in _orders.take(15))
                            Card(
                              child: ListTile(
                                title: Text(
                                    '${ord['orderNumber']} · ${ord['customerName']}'),
                                subtitle: Text(
                                    'Order: ${ord['status']} · Payment: ${ord['paymentStatus']}'),
                                trailing: Text(formatInr(ord['totalInr'])),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: const [
          NavigationDestination(
              icon: Icon(Icons.dashboard_outlined), label: 'Dashboard'),
          NavigationDestination(
              icon: Icon(Icons.payments_outlined), label: 'Payments'),
          NavigationDestination(
              icon: Icon(Icons.inventory_2_outlined), label: 'Products'),
          NavigationDestination(
              icon: Icon(Icons.receipt_long_outlined), label: 'Orders'),
        ],
      ),
    );
  }
}

class _KpiTile extends StatelessWidget {
  final String label;
  final String value;
  const _KpiTile(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Expanded(child: Text(label)),
            Text(value,
                style:
                    const TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
          ],
        ),
      ),
    );
  }
}
