package dev.area.spike

import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

private const val PREFS = "settings"
private const val KEY_SERVER = "server_address"

// 10.0.2.2 is the host machine as seen from the Android emulator.
private const val DEFAULT_SERVER = "http://10.0.2.2:8080"
private const val TIMEOUT_MS = 5_000

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val savedServer = prefs.getString(KEY_SERVER, null) ?: DEFAULT_SERVER

        setContent {
            val colors = if (isSystemInDarkTheme()) darkColorScheme() else lightColorScheme()
            MaterialTheme(colorScheme = colors) {
                PingScreen(
                    initialServer = savedServer,
                    onServerUsed = { prefs.edit().putString(KEY_SERVER, it).apply() },
                )
            }
        }
    }
}

sealed interface PingResult {
    data object Idle : PingResult
    data object Loading : PingResult
    data class Ok(val status: String, val millis: Long) : PingResult
    data class Failed(val reason: String) : PingResult
}

@Composable
fun PingScreen(initialServer: String, onServerUsed: (String) -> Unit) {
    var server by rememberSaveable { mutableStateOf(initialServer) }
    var result by remember { mutableStateOf<PingResult>(PingResult.Idle) }
    val scope = rememberCoroutineScope()

    fun ping() {
        val base = normalizeServer(server)
        server = base
        onServerUsed(base)
        result = PingResult.Loading
        scope.launch {
            result = withContext(Dispatchers.IO) { callPing(base) }
        }
    }

    Scaffold { innerPadding ->
        Column(
            modifier = Modifier
                .padding(innerPadding)
                .padding(24.dp)
                .fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                text = stringResource(R.string.title),
                style = MaterialTheme.typography.headlineSmall,
            )

            OutlinedTextField(
                value = server,
                onValueChange = { server = it },
                label = { Text(stringResource(R.string.server_label)) },
                supportingText = { Text(stringResource(R.string.server_hint)) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Go,
                ),
                keyboardActions = KeyboardActions(onGo = { ping() }),
                modifier = Modifier.fillMaxWidth(),
            )

            Button(
                onClick = { ping() },
                enabled = result != PingResult.Loading,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(stringResource(R.string.ping_button))
            }

            val current = result
            Text(
                text = when (current) {
                    PingResult.Idle -> stringResource(R.string.result_idle)
                    PingResult.Loading -> stringResource(R.string.result_loading)
                    is PingResult.Ok -> "status: ${current.status}"
                    is PingResult.Failed -> stringResource(R.string.result_error, current.reason)
                },
                style = MaterialTheme.typography.titleLarge,
                color = if (current is PingResult.Failed) {
                    MaterialTheme.colorScheme.error
                } else {
                    MaterialTheme.colorScheme.onSurface
                },
                // TalkBack reads the result out loud when it changes.
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
            if (current is PingResult.Ok) {
                Text(
                    text = stringResource(R.string.result_time, current.millis),
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
    }
}

/** Trims the input, drops a trailing slash and adds `http://` when no scheme is given. */
fun normalizeServer(input: String): String {
    val trimmed = input.trim().trimEnd('/')
    val hasScheme = trimmed.startsWith("http://") || trimmed.startsWith("https://")
    return if (hasScheme) trimmed else "http://$trimmed"
}

/** Blocking call: run it off the main thread. */
fun callPing(base: String): PingResult {
    val started = System.nanoTime()
    val connection = try {
        URL("$base/ping").openConnection() as HttpURLConnection
    } catch (e: Exception) {
        return PingResult.Failed(describe(e))
    }
    return try {
        connection.connectTimeout = TIMEOUT_MS
        connection.readTimeout = TIMEOUT_MS
        val code = connection.responseCode
        if (code !in 200..299) {
            PingResult.Failed("HTTP $code")
        } else {
            val body = connection.inputStream.bufferedReader().use { it.readText() }
            val millis = (System.nanoTime() - started) / 1_000_000
            val status = JSONObject(body).optString("status")
            if (status.isEmpty()) {
                PingResult.Failed("no \"status\" field in $body")
            } else {
                PingResult.Ok(status, millis)
            }
        }
    } catch (e: Exception) {
        PingResult.Failed(describe(e))
    } finally {
        connection.disconnect()
    }
}

private fun describe(e: Exception): String =
    listOfNotNull(e.javaClass.simpleName, e.message).joinToString(": ")
