package org.exarhteam.iitc_mobile.async

import android.app.AlertDialog
import android.os.AsyncTask
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.exarhteam.iitc_mobile.IITC_Mobile
import org.exarhteam.iitc_mobile.Log
import java.io.IOException

/*
 * this class parses the http response of a web page.
 * since network operations shouldn't be done on main UI thread
 * (NetworkOnMainThread exception is thrown) we use an async task for this.
 */
@Suppress("DEPRECATION")
class CheckHttpResponse(private val mIitc: IITC_Mobile) : AsyncTask<String, Void, Boolean>() {

    private val client = OkHttpClient()

    @Deprecated("Deprecated in Java")
    override fun doInBackground(vararg urls: String): Boolean {
        // check http responses and disable splash screen on error
        var response: Response? = null
        try {
            response = client.newCall(
                Request.Builder()
                    .url(urls[0])
                    .get()
                    .build()
            ).execute()
            val code = response.code()
            if (code != 200) {
                Log.d("received error code: $code")
                mIitc.runOnUiThread { mIitc.setLoadingState(false) }
                // TODO: remove when google login issue is fixed
                if (urls[0].contains("uberauth=WILL_NOT_SIGN_IN")) {
                    return true
                }
            }
        } catch (e: IOException) {
            Log.w(e)
        } finally {
            response?.body()?.close()
        }
        return false
    }

    /*
     * TEMPORARY WORKAROUND for Google login fail
     */
    @Deprecated("Deprecated in Java")
    override fun onPostExecute(aBoolean: Boolean) {
        if (aBoolean) {
            Log.d("google auth error, redirecting to work-around page")
            val alertDialogBuilder = AlertDialog.Builder(mIitc)

            // set title
            alertDialogBuilder.setTitle("LOGIN FAILED!")

            // set dialog message
            alertDialogBuilder
                .setMessage(
                    "This is caused by Google and hopefully fixed soon. " +
                        "To workaround this issue:\n" +
                        "• Choose 'Cancel' when asked to choose an account " +
                        "and manually enter your email address and password into the web page\n" +
                        "• If you don't see the account chooser, delete apps cache/data " +
                        "to force a new login session and handle it as described above"
                )
                .setCancelable(true)
                .setNeutralButton("Reload now") { dialog, _ ->
                    dialog.cancel()
                    mIitc.reloadIITC()
                }

            // create alert dialog
            val alertDialog = alertDialogBuilder.create()

            // show it
            alertDialog.show()
        }
    }
}
