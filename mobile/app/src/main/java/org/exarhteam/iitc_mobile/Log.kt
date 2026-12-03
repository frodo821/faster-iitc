package org.exarhteam.iitc_mobile

import android.annotation.SuppressLint
import android.webkit.ConsoleMessage
import android.webkit.ConsoleMessage.MessageLevel
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.LinkedList
import java.util.regex.Pattern

// The default-tag overloads call the deprecated tagged ones, as the Java version did.
@Suppress("DEPRECATION")
object Log {
    private val CONSOLE_MAPPING = hashMapOf(
        MessageLevel.TIP to android.util.Log.VERBOSE,
        MessageLevel.LOG to android.util.Log.INFO,
        MessageLevel.WARNING to android.util.Log.WARN,
        MessageLevel.ERROR to android.util.Log.ERROR,
        MessageLevel.DEBUG to android.util.Log.DEBUG,
    )

    @SuppressLint("SimpleDateFormat")
    private val FORMATTER = SimpleDateFormat("HH:mm:ss.SSS")
    private val RECEIVERS: MutableList<Receiver> = LinkedList()
    private val URL_PATTERN = Pattern.compile(
        "^https?://([a-z.-]+)" + Pattern.quote(IITC_FileManager.DOMAIN) + "/(.*)$",
        Pattern.CASE_INSENSITIVE
    )

    const val CONSOLE_TAG = "iitcm-console"
    const val DEFAULT_TAG = "iitcm"

    const val ASSERT = android.util.Log.ASSERT
    const val DEBUG = android.util.Log.DEBUG
    const val ERROR = android.util.Log.ERROR
    const val INFO = android.util.Log.INFO
    const val VERBOSE = android.util.Log.VERBOSE
    const val WARN = android.util.Log.WARN

    // android.util.Log throws a NullPointerException for a null message without a throwable; the `msg!!` below
    // keep that, after the receivers have seen the message as before.
    @Synchronized
    private fun log(priority: Int, tag: String?, msg: String?, tr: Throwable?) {
        val message = Message(Date(), priority, tag, msg, tr)
        for (receiver in RECEIVERS) {
            receiver.handle(message)
        }
    }

    @JvmStatic
    fun addReceiver(receiver: Receiver) {
        RECEIVERS.add(receiver)
    }

    @JvmStatic
    fun d(msg: String?) {
        d(DEFAULT_TAG, msg)
    }

    @Deprecated("A default tag is provided by Log.d")
    @JvmStatic
    fun d(tag: String?, msg: String?) {
        log(android.util.Log.DEBUG, tag, msg, null)
        android.util.Log.d(tag, msg!!)
    }

    @Deprecated("A default tag is provided by Log.d")
    @JvmStatic
    fun d(tag: String?, msg: String?, tr: Throwable?) {
        log(android.util.Log.DEBUG, tag, msg, tr)
        android.util.Log.d(tag, msg, tr)
    }

    @JvmStatic
    fun d(msg: String?, tr: Throwable?) {
        d(DEFAULT_TAG, msg, tr)
    }

    @JvmStatic
    fun d(tr: Throwable) {
        d("Unexpected " + tr.javaClass.canonicalName, tr)
    }

    @JvmStatic
    fun e(msg: String?) {
        e(DEFAULT_TAG, msg)
    }

    @Deprecated("A default tag is provided by Log.e")
    @JvmStatic
    fun e(tag: String?, msg: String?) {
        log(android.util.Log.ERROR, tag, msg, null)
        android.util.Log.e(tag, msg!!)
    }

    @Deprecated("A default tag is provided by Log.e")
    @JvmStatic
    fun e(tag: String?, msg: String?, tr: Throwable?) {
        log(android.util.Log.ERROR, tag, msg, tr)
        android.util.Log.e(tag, msg, tr)
    }

    @JvmStatic
    fun e(msg: String?, tr: Throwable?) {
        e(DEFAULT_TAG, msg, tr)
    }

    @JvmStatic
    fun e(tr: Throwable) {
        e("Unexpected " + tr.javaClass.canonicalName, tr)
    }

    @JvmStatic
    fun i(msg: String?) {
        i(DEFAULT_TAG, msg)
    }

    @Deprecated("A default tag is provided by Log.i")
    @JvmStatic
    fun i(tag: String?, msg: String?) {
        log(android.util.Log.INFO, tag, msg, null)
        android.util.Log.i(tag, msg!!)
    }

    @Deprecated("A default tag is provided by Log.i")
    @JvmStatic
    fun i(tag: String?, msg: String?, tr: Throwable?) {
        log(android.util.Log.INFO, tag, msg, tr)
        android.util.Log.i(tag, msg, tr)
    }

    @JvmStatic
    fun i(msg: String?, tr: Throwable?) {
        i(DEFAULT_TAG, msg, tr)
    }

    @JvmStatic
    fun i(tr: Throwable) {
        i("Unexpected " + tr.javaClass.canonicalName, tr)
    }

    @JvmStatic
    fun log(message: ConsoleMessage): Boolean {
        var msg = message.sourceId()

        if (msg == null || "" == msg) {
            msg = "<no source>"
        } else {
            val matcher = URL_PATTERN.matcher(msg)
            if (matcher.matches()) {
                msg = "<" + matcher.group(1) + "/" + matcher.group(2) + ">"
            }
        }

        msg += ":" + message.lineNumber() + ": " + message.message()

        val priority = CONSOLE_MAPPING[message.messageLevel()]

        if (priority != null) {
            log(priority, CONSOLE_TAG, msg, null)
            android.util.Log.println(priority, CONSOLE_TAG, msg)
            return true
        }

        w(
            CONSOLE_TAG, "Warning: unknown message level in Logger.log(ConsoleMessage message): " +
                message.messageLevel().ordinal + "/" + message.messageLevel().name
        )
        return false
    }

    @JvmStatic
    fun println(priority: Int, msg: String?): Int {
        return println(priority, DEFAULT_TAG, msg)
    }

    @Deprecated("A default tag is provided by Log.println")
    @JvmStatic
    fun println(priority: Int, tag: String?, msg: String?): Int {
        log(priority, tag, msg, null)
        return android.util.Log.println(priority, tag, msg!!)
    }

    @JvmStatic
    fun removeReceiver(receiver: Receiver) {
        RECEIVERS.remove(receiver)
    }

    @JvmStatic
    fun v(msg: String?) {
        v(DEFAULT_TAG, msg)
    }

    @Deprecated("A default tag is provided by Log.v")
    @JvmStatic
    fun v(tag: String?, msg: String?) {
        log(android.util.Log.VERBOSE, tag, msg, null)
        android.util.Log.v(tag, msg!!)
    }

    @Deprecated("A default tag is provided by Log.v")
    @JvmStatic
    fun v(tag: String?, msg: String?, tr: Throwable?) {
        log(android.util.Log.VERBOSE, tag, msg, tr)
        android.util.Log.v(tag, msg, tr)
    }

    @JvmStatic
    fun v(msg: String?, tr: Throwable?) {
        v(DEFAULT_TAG, msg, tr)
    }

    @JvmStatic
    fun v(tr: Throwable) {
        v("Unexpected " + tr.javaClass.canonicalName, tr)
    }

    @JvmStatic
    fun w(msg: String?) {
        w(DEFAULT_TAG, msg)
    }

    @Deprecated("A default tag is provided by Log.w")
    @JvmStatic
    fun w(tag: String?, msg: String?) {
        log(android.util.Log.WARN, tag, msg, null)
        android.util.Log.w(tag, msg!!)
    }

    @Deprecated("A default tag is provided by Log.w")
    @JvmStatic
    fun w(tag: String?, msg: String?, tr: Throwable?) {
        log(android.util.Log.WARN, tag, msg, tr)
        android.util.Log.w(tag, msg, tr)
    }

    @JvmStatic
    fun w(msg: String?, tr: Throwable?) {
        w(DEFAULT_TAG, msg, tr)
    }

    @JvmStatic
    fun w(tr: Throwable) {
        w("Unexpected " + tr.javaClass.canonicalName, tr)
    }

    class Message internal constructor(
        val date: Date,
        val priority: Int,
        val tag: String?,
        val msg: String?,
        val tr: Throwable?
    ) {
        val dateString: String
            get() = FORMATTER.format(date)

        override fun toString(): String {
            val priority = when (priority) {
                ASSERT -> "ASSERT"
                DEBUG -> "DEBUG"
                ERROR -> "ERROR"
                // The Java version fell through from INFO to WARN; kept as it was.
                INFO, WARN -> "WARN"
                VERBOSE -> "VERBOSE"
                else -> "UNKNOWN"
            }

            var msg = msg
            if (tr != null) {
                val sw = StringWriter()
                val pw = PrintWriter(sw)
                tr.printStackTrace(pw)

                msg = if (msg.isNullOrEmpty()) sw.toString() else msg + "\n" + sw.toString()
            }

            return "$dateString $priority $tag\n$msg"
        }
    }

    fun interface Receiver {
        fun handle(message: Message)
    }
}
