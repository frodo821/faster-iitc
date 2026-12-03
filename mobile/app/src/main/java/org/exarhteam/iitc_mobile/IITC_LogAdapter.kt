package org.exarhteam.iitc_mobile

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.PopupMenu
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import org.exarhteam.iitc_mobile.Log.Message
import java.io.PrintWriter
import java.io.StringWriter

class IITC_LogAdapter internal constructor(private val mIitc: IITC_Mobile) :
    RecyclerView.Adapter<IITC_LogAdapter.ViewHolder>(), Log.Receiver {

    private var mObservers = 0
    private val logs: MutableList<Message> = ArrayList()
    private var isScrollToEnd = true
    private var manualPosition = -1

    init {
        mIitc.debugScrollButton.setOnClickListener {
            val posId: Int
            if (manualPosition < 0) {
                posId = itemCount - 1
            } else {
                posId = manualPosition
                manualPosition = -2
            }
            mIitc.mLvDebug.smoothScrollToPosition(posId)
        }

        mIitc.mLvDebug.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrolled(recyclerView: RecyclerView, dx: Int, dy: Int) {
                super.onScrolled(recyclerView, dx, dy)

                if (mIitc.isDebugEnd) {
                    mIitc.debugScrollButton.hide(false)
                    isScrollToEnd = true
                    manualPosition = -1
                } else {
                    mIitc.debugScrollButton.show()
                    isScrollToEnd = false
                    if (manualPosition == -1) {
                        manualPosition = itemCount - 1
                    }
                }
            }
        })
    }

    override fun handle(message: Message) {
        mIitc.runOnUiThread {
            val newId = itemCount
            logs.add(newId, message)
            notifyItemInserted(newId)

            if (isScrollToEnd) {
                mIitc.mLvDebug.scrollToPosition(newId)
            }
        }
    }

    override fun registerAdapterDataObserver(dataSetObserver: RecyclerView.AdapterDataObserver) {
        super.registerAdapterDataObserver(dataSetObserver)
        if (mObservers < 1) Log.addReceiver(this)

        mObservers++
    }

    override fun unregisterAdapterDataObserver(dataSetObserver: RecyclerView.AdapterDataObserver) {
        super.unregisterAdapterDataObserver(dataSetObserver)
        mObservers--

        if (mObservers < 1) {
            clear()
            Log.removeReceiver(this)
        }
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val rowItem = LayoutInflater.from(parent.context).inflate(
            if (viewType == 0) R.layout.view_log_msg_odd else R.layout.view_log_msg_even, parent, false
        )
        return ViewHolder(rowItem)
    }

    override fun getItemViewType(position: Int): Int = position % 2

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        val item = logs[position]

        when (item.priority) {
            Log.ASSERT, Log.ERROR -> holder.icon.setImageResource(R.drawable.ic_action_error_red)
            Log.WARN -> holder.icon.setImageResource(R.drawable.ic_action_warning_yellow)
            else -> holder.icon.setImageResource(R.drawable.ic_action_about)
        }

        holder.tag.text = item.tag
        holder.time.text = item.dateString

        var msg = item.msg
        val tr = item.tr
        if (tr != null) {
            val sw = StringWriter()
            val pw = PrintWriter(sw)
            tr.printStackTrace(pw)

            msg = if (msg.isNullOrEmpty()) sw.toString() else msg + "\n" + sw.toString()
        }

        holder.msg.text = msg
    }

    override fun getItemCount(): Int = logs.size

    fun clear() {
        logs.clear()
        notifyDataSetChanged()
    }

    inner class ViewHolder internal constructor(view: View) : RecyclerView.ViewHolder(view) {
        val icon: ImageView = view.findViewById(R.id.log_type)
        val msg: TextView = view.findViewById(R.id.log_msg)
        val tag: TextView = view.findViewById(R.id.log_tag)
        val time: TextView = view.findViewById(R.id.log_time)

        init {
            view.setOnLongClickListener(::onLongClick)
        }

        private fun onLongClick(view: View): Boolean {
            val textView = view.findViewById<TextView>(R.id.log_msg)

            val popupMenu = PopupMenu(mIitc, view)
            popupMenu.menuInflater.inflate(R.menu.debug, popupMenu.menu)

            popupMenu.setOnMenuItemClickListener { menuitem ->
                when (menuitem.itemId) {
                    R.id.menu_copy -> {
                        mIitc.clipboardCopy(textView.text.toString())
                        true
                    }
                    R.id.menu_delete -> {
                        @Suppress("DEPRECATION")
                        val position = adapterPosition
                        logs.removeAt(position)
                        notifyItemRemoved(position)
                        true
                    }
                    else -> false
                }
            }

            popupMenu.show()
            return true
        }
    }
}
