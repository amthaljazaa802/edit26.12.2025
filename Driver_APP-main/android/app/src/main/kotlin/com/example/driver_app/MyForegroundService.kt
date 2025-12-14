package com.example.driver_app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import com.google.android.gms.location.*
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

class MyForegroundService : Service() {

    private lateinit var fusedClient: FusedLocationProviderClient
    private var locationCallback: LocationCallback? = null
    private var isTrackingStarted = false  // Flag to prevent multiple registrations
    private var wakeLock: PowerManager.WakeLock? = null
    private val prefs by lazy { getSharedPreferences("driver_app_foreground", Context.MODE_PRIVATE) }
    private val pendingQueue = mutableListOf<PendingLocationPayload>()
    @Volatile private var isFlushingQueue = false
    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .build()

    companion object {
        const val CHANNEL_ID = "driver_foreground_channel"
        const val NOTIF_ID = 1001
    }

    override fun onCreate() {
        super.onCreate()
        fusedClient = LocationServices.getFusedLocationProviderClient(this)
        createNotificationChannel()
        loadPendingQueue()
        
        // Acquire WakeLock to prevent CPU sleep
        val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = powerManager.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "DriverApp::LocationWakeLock"
        )
        wakeLock?.acquire(10*60*60*1000L /*10 hours*/)
        android.util.Log.d("MyForegroundService", "WakeLock acquired")
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val apiBase = intent?.getStringExtra("api_base_url")
        val driverToken = intent?.getStringExtra("driver_token")
        val busId = intent?.getIntExtra("bus_id", -1) ?: -1
        val deviceId = intent?.getStringExtra("device_id")
        val isStopRequest = intent?.getBooleanExtra("stop_service", false) == true

        android.util.Log.d(
            "MyForegroundService",
            "onStartCommand: apiBase=$apiBase, busId=$busId, hasToken=${driverToken != null}, deviceIdPresent=${!deviceId.isNullOrBlank()}, isTrackingStarted=$isTrackingStarted, isStopRequest=$isStopRequest"
        )

        if (isStopRequest) {
            android.util.Log.d("MyForegroundService", "Stop request received before restarting service")
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(Service.STOP_FOREGROUND_REMOVE)
                } else {
                    @Suppress("DEPRECATION")
                    stopForeground(true)
                }
            } catch (e: Exception) {
                android.util.Log.e("MyForegroundService", "Failed to remove notification on stop: ${e.message}", e)
            }
            stopSelf()
            return START_NOT_STICKY
        }

        val notification = buildNotification("Tracking", "Bus #$busId tracking active")
        startForeground(NOTIF_ID, notification)

        flushQueuedLocations()

        // Only start location updates if not already started
        if (!isTrackingStarted) {
            startLocationUpdates(apiBase, driverToken, deviceId, busId)
            isTrackingStarted = true
        } else {
            android.util.Log.d("MyForegroundService", "Location tracking already started, ignoring duplicate call")
        }

        return START_STICKY
    }

    private fun startLocationUpdates(apiBase: String?, driverToken: String?, deviceId: String?, busId: Int) {
        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 1_000L)
            .setMinUpdateIntervalMillis(1_000L)  // تحديث كل ثانية للحصول على تتبع فوري
            .setMaxUpdateDelayMillis(500L)       // إرسال التحديثات بسرعة (نصف ثانية)
            .setMinUpdateDistanceMeters(0f)      // 0 = إرسال حتى لو لم تتحرك
            .setWaitForAccurateLocation(false)   // عدم الانتظار للدقة العالية
            .build()

        locationCallback = object : LocationCallback() {
            override fun onLocationResult(result: LocationResult) {
                val location = result.lastLocation ?: return
                val lat = location.latitude
                val lon = location.longitude
                android.util.Log.d("MyForegroundService", "Got location: lat=$lat, lon=$lon")
                val json = JSONObject()
                json.put("latitude", lat)
                json.put("longitude", lon)
                json.put("speed", location.speed)
                json.put("timestamp", System.currentTimeMillis())
                val url = if (apiBase != null && busId != -1) "$apiBase/buses/$busId/update-location/" else null
                if (url != null && driverToken != null && !deviceId.isNullOrBlank()) {
                    android.util.Log.d("MyForegroundService", "Posting to: $url")
                    flushQueuedLocations()
                    postLocation(url, driverToken, deviceId, json.toString())
                } else {
                    android.util.Log.w("MyForegroundService", "Missing URL or token, cannot post")
                }
            }
        }

        try {
            fusedClient.requestLocationUpdates(request, locationCallback!!, Looper.getMainLooper())
        } catch (e: SecurityException) {
            e.printStackTrace()
        }
    }

    private fun postLocation(url: String, token: String, deviceId: String, jsonBody: String) {
        val request = createRequest(url, token, deviceId, jsonBody)
        client.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                android.util.Log.e("MyForegroundService", "POST failed: ${e.message}", e)
                enqueuePendingLocation(
                    PendingLocationPayload(url = url, token = token, deviceId = deviceId, body = jsonBody)
                )
            }

            override fun onResponse(call: Call, response: Response) {
                val statusCode = response.code
                val bodySnippet = response.body?.string()?.take(200) ?: ""
                android.util.Log.d("MyForegroundService", "POST response: status=$statusCode, body=$bodySnippet")
                if (!response.isSuccessful) {
                    android.util.Log.w("MyForegroundService", "POST unsuccessful: $statusCode")
                    enqueuePendingLocation(
                        PendingLocationPayload(url = url, token = token, deviceId = deviceId, body = jsonBody)
                    )
                }
                response.close()
                flushQueuedLocations()
            }
        })
    }

    private fun enqueuePendingLocation(payload: PendingLocationPayload) {
        synchronized(pendingQueue) {
            pendingQueue.add(payload)
            persistPendingQueueLocked()
            android.util.Log.d("MyForegroundService", "Queued pending update. total=${pendingQueue.size}")
        }
    }

    private fun persistPendingQueueLocked() {
        val array = JSONArray()
        for (payload in pendingQueue) {
            val obj = JSONObject()
            obj.put("url", payload.url)
            obj.put("token", payload.token)
            obj.put("deviceId", payload.deviceId)
            obj.put("body", payload.body)
            array.put(obj)
        }
        prefs.edit().putString("pending_updates", array.toString()).apply()
    }

    private fun loadPendingQueue() {
        val stored = prefs.getString("pending_updates", null) ?: return
        try {
            val array = JSONArray(stored)
            synchronized(pendingQueue) {
                pendingQueue.clear()
                for (i in 0 until array.length()) {
                    val obj = array.getJSONObject(i)
                    pendingQueue.add(
                        PendingLocationPayload(
                            url = obj.getString("url"),
                            token = obj.getString("token"),
                            deviceId = obj.getString("deviceId"),
                            body = obj.getString("body")
                        )
                    )
                }
            }
            android.util.Log.d("MyForegroundService", "Loaded ${pendingQueue.size} pending updates from disk")
        } catch (e: Exception) {
            android.util.Log.e("MyForegroundService", "Failed to parse pending queue: ${e.message}")
            prefs.edit().remove("pending_updates").apply()
        }
    }

    private fun flushQueuedLocations() {
        synchronized(pendingQueue) {
            if (pendingQueue.isEmpty()) {
                return
            }
        }
        if (isFlushingQueue) {
            return
        }
        if (!isNetworkAvailable()) {
            android.util.Log.d("MyForegroundService", "Network unavailable, pending queue will wait")
            return
        }
        isFlushingQueue = true
        sendNextQueuedLocation()
    }

    private fun sendNextQueuedLocation() {
        val payload = synchronized(pendingQueue) {
            pendingQueue.firstOrNull()
        }
        if (payload == null) {
            isFlushingQueue = false
            android.util.Log.d("MyForegroundService", "Pending queue drained")
            return
        }

        val request = createRequest(payload.url, payload.token, payload.deviceId, payload.body)
        client.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                android.util.Log.e("MyForegroundService", "Queued POST failed: ${e.message}", e)
                isFlushingQueue = false
            }

            override fun onResponse(call: Call, response: Response) {
                val statusCode = response.code
                val bodySnippet = response.body?.string()?.take(200) ?: ""
                android.util.Log.d(
                    "MyForegroundService",
                    "Queued POST response: status=$statusCode, body=$bodySnippet"
                )
                val successful = response.isSuccessful
                response.close()
                if (successful) {
                    synchronized(pendingQueue) {
                        if (pendingQueue.isNotEmpty()) {
                            pendingQueue.removeAt(0)
                            persistPendingQueueLocked()
                        }
                    }
                    sendNextQueuedLocation()
                } else {
                    android.util.Log.w("MyForegroundService", "Queued POST unsuccessful: $statusCode")
                    isFlushingQueue = false
                }
            }
        })
    }

    private fun createRequest(url: String, token: String, deviceId: String, jsonBody: String): Request {
        val body = jsonBody.toRequestBody("application/json; charset=utf-8".toMediaTypeOrNull())
        return Request.Builder()
            .url(url)
            .post(body)
            .addHeader("Authorization", "Token $token")
            .addHeader("X-Device-Id", deviceId)
            .addHeader("ngrok-skip-browser-warning", "true")
            .build()
    }

    private fun isNetworkAvailable(): Boolean {
        val connectivityManager = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return false
        val network = connectivityManager.activeNetwork ?: return false
        val capabilities = connectivityManager.getNetworkCapabilities(network) ?: return false
        return capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ||
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
    }

    private data class PendingLocationPayload(
        val url: String,
        val token: String,
        val deviceId: String,
        val body: String
    )

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID, 
                "Driver Tracking", 
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                setShowBadge(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(title: String, content: String): Notification {
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(content)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)  // Prevent user from dismissing
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    override fun onDestroy() {
        super.onDestroy()
        android.util.Log.d("MyForegroundService", "🛑 onDestroy called - stopping service")
        isTrackingStarted = false
        
        // Remove location updates first
        try {
            locationCallback?.let { 
                fusedClient.removeLocationUpdates(it)
                locationCallback = null
                android.util.Log.d("MyForegroundService", "✅ Location updates removed")
            }
        } catch (e: Exception) {
            android.util.Log.e("MyForegroundService", "❌ Error removing location updates: ${e.message}")
        }
        
        // Release WakeLock
        try {
            wakeLock?.let {
                if (it.isHeld) {
                    it.release()
                    android.util.Log.d("MyForegroundService", "✅ WakeLock released")
                }
                wakeLock = null
            }
        } catch (e: Exception) {
            android.util.Log.e("MyForegroundService", "❌ Error releasing WakeLock: ${e.message}")
        }
        
        // Stop foreground
        try {
            stopForeground(STOP_FOREGROUND_REMOVE)
            android.util.Log.d("MyForegroundService", "✅ Foreground notification removed")
        } catch (e: Exception) {
            android.util.Log.e("MyForegroundService", "❌ Error stopping foreground: ${e.message}")
        }
        
        android.util.Log.d("MyForegroundService", "✅ Service fully stopped")
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
