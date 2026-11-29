import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

void main() => runApp(const App());

class App extends StatelessWidget {
  const App({super.key});

  @override
  Widget build(BuildContext context) {
    return const MaterialApp(
      title: 'AREA spike — Flutter',
      home: PingPage(),
    );
  }
}

sealed class PingState {
  const PingState();
}

class Idle extends PingState {
  const Idle();
}

class Loading extends PingState {
  const Loading();
}

class Ok extends PingState {
  const Ok(this.status);
  final String status;
}

class Failure extends PingState {
  const Failure(this.message);
  final String message;
}

class PingPage extends StatefulWidget {
  const PingPage({super.key});

  @override
  State<PingPage> createState() => _PingPageState();
}

class _PingPageState extends State<PingPage> {
  final _controller = TextEditingController(text: 'http://10.0.2.2:8080');
  PingState _ping = const Idle();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _callPing() async {
    setState(() => _ping = const Loading());
    try {
      final base = _controller.text.trim().replaceAll(RegExp(r'/+$'), '');
      final res = await http.get(Uri.parse('$base/ping'));
      if (res.statusCode < 200 || res.statusCode >= 300) {
        setState(() => _ping = Failure('HTTP ${res.statusCode}'));
        return;
      }
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      setState(() => _ping = Ok('${body['status']}'));
    } catch (e) {
      setState(() => _ping = Failure('$e'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = switch (_ping) {
      Idle() => '',
      Loading() => 'Pinging…',
      Ok(:final status) => 'status: $status',
      Failure(:final message) => 'error: $message',
    };
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              TextField(
                controller: _controller,
                keyboardType: TextInputType.url,
                autocorrect: false,
                decoration: const InputDecoration(
                  labelText: 'Server address',
                  border: OutlineInputBorder(),
                ),
              ),
              FilledButton(
                onPressed: _ping is Loading ? null : _callPing,
                child: const Text('Ping server'),
              ),
              Semantics(
                liveRegion: true,
                child: Text(text, style: const TextStyle(fontSize: 18)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
