package org.exarhteam.iitc_mobile.compass

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorManager

abstract class Compass {
    private val mListeners = ArrayList<CompassListener>()
    private var mStarted = false

    protected abstract fun onStart()

    protected abstract fun onStop()

    protected fun publishOrientation(x: Float, y: Float, z: Float) {
        for (listener in mListeners) listener.onCompassChanged(x, y, z)
    }

    fun registerListener(listener: CompassListener) {
        mListeners.add(listener)
        if (!mStarted) {
            onStart()
            mStarted = true
        }
    }

    fun unregisterListener(listener: CompassListener) {
        mListeners.remove(listener)
        if (mListeners.isEmpty()) {
            onStop()
            mStarted = false
        }
    }

    companion object {
        @JvmStatic
        fun getDefaultCompass(context: Context): Compass? {
            val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager

            val rotationVector = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
            if (rotationVector != null) {
                return RotationVectorCompass(context)
            }

            // No compass available on this device
            return null
        }
    }
}
