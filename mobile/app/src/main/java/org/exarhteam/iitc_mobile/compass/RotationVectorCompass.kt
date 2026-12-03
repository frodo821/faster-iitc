package org.exarhteam.iitc_mobile.compass

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager

class RotationVectorCompass(context: Context) : Compass() {
    private val mSensorManager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val mRotationVectorSensor: Sensor? = mSensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
    private val mSensorListener = SensorListener()
    private val mRotationMatrix = FloatArray(9)
    private val mOrientation = FloatArray(3)
    private var mLastUpdate = 0L

    override fun onStart() {
        if (mRotationVectorSensor != null) {
            mSensorManager.registerListener(mSensorListener, mRotationVectorSensor, SensorManager.SENSOR_DELAY_UI)
        }
    }

    override fun onStop() {
        mSensorManager.unregisterListener(mSensorListener)
    }

    private inner class SensorListener : SensorEventListener {
        override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) {}

        override fun onSensorChanged(event: SensorEvent) {
            if (event.sensor.type == Sensor.TYPE_ROTATION_VECTOR) {
                // Rate limiting
                if (event.timestamp - mLastUpdate < SENSOR_DELAY_CUSTOM) {
                    return
                }
                mLastUpdate = event.timestamp

                // Convert rotation vector to rotation matrix
                SensorManager.getRotationMatrixFromVector(mRotationMatrix, event.values)

                // Get orientation from rotation matrix
                SensorManager.getOrientation(mRotationMatrix, mOrientation)

                // Publish orientation (azimuth, pitch, roll)
                publishOrientation(mOrientation[0], mOrientation[1], mOrientation[2])
            }
        }
    }

    private companion object {
        const val SENSOR_DELAY_CUSTOM = 50_000_000L // 50ms for smooth updates
    }
}
