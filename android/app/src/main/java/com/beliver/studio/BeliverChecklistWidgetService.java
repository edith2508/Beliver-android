package com.beliver.studio;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Paint;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.util.ArrayList;
import java.util.List;

/**
 * RemoteViewsService backing the scrollable Today's Study Checklist home-screen widget.
 * Renders ALL topics across 3 ordered sections (Fresh Topics -> Revisions -> Dues)
 * with interactive checkmarks in front of each topic name.
 */
public class BeliverChecklistWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new ChecklistRemoteViewsFactory(getApplicationContext());
    }

    private static final class RowEntry {
        final boolean isHeader;
        final String headerTitle;
        final int headerColor;
        final BeliverWidgetDataHelper.ChecklistItem item;

        RowEntry(String headerTitle, int headerColor) {
            this.isHeader = true;
            this.headerTitle = headerTitle;
            this.headerColor = headerColor;
            this.item = null;
        }

        RowEntry(BeliverWidgetDataHelper.ChecklistItem item) {
            this.isHeader = false;
            this.headerTitle = null;
            this.headerColor = 0;
            this.item = item;
        }
    }

    private static final class ChecklistRemoteViewsFactory implements RemoteViewsFactory {
        private final Context context;
        private final List<RowEntry> rows = new ArrayList<>();

        ChecklistRemoteViewsFactory(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() {
            reload();
        }

        @Override
        public void onDataSetChanged() {
            reload();
        }

        private void reload() {
            rows.clear();
            BeliverWidgetDataHelper.LiveWidgetState live = BeliverWidgetDataHelper.computeLiveState(context);

            // Section 1: Today's Fresh Topics (top)
            if (!live.freshItems.isEmpty()) {
                rows.add(new RowEntry(
                        "TODAY'S FRESH TOPICS (" + live.freshItems.size() + ")",
                        Color.parseColor("#34D399")
                ));
                for (BeliverWidgetDataHelper.ChecklistItem item : live.freshItems) {
                    rows.add(new RowEntry(item));
                }
            }

            // Section 2: Today's Revisions (middle)
            if (!live.revisionItems.isEmpty()) {
                rows.add(new RowEntry(
                        "TODAY'S REVISIONS (" + live.revisionItems.size() + ")",
                        Color.parseColor("#38BDF8")
                ));
                for (BeliverWidgetDataHelper.ChecklistItem item : live.revisionItems) {
                    rows.add(new RowEntry(item));
                }
            }

            // Section 3: Dues — all overdue topics & overdue revisions (bottom)
            if (!live.dueItems.isEmpty()) {
                rows.add(new RowEntry(
                        "DUES · OVERDUE (" + live.dueItems.size() + ")",
                        Color.parseColor("#FB7185")
                ));
                for (BeliverWidgetDataHelper.ChecklistItem item : live.dueItems) {
                    rows.add(new RowEntry(item));
                }
            }
        }

        @Override
        public void onDestroy() {
            rows.clear();
        }

        @Override
        public int getCount() {
            return rows.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= rows.size()) {
                return null;
            }
            RowEntry row = rows.get(position);
            if (row.isHeader) {
                RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_beliver_checklist_header);
                rv.setTextViewText(R.id.widget_chk_section_title, row.headerTitle);
                rv.setTextColor(R.id.widget_chk_section_title, row.headerColor);
                return rv;
            }

            BeliverWidgetDataHelper.ChecklistItem item = row.item;
            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_beliver_checklist_row);
            rv.setTextViewText(R.id.widget_chk_row_box, item.done ? "☑" : "☐");
            rv.setTextColor(
                    R.id.widget_chk_row_box,
                    item.done ? Color.parseColor("#34D399") : Color.parseColor("#CBD5E1")
            );
            rv.setTextViewText(R.id.widget_chk_row_title, item.title);
            rv.setTextColor(
                    R.id.widget_chk_row_title,
                    item.done ? Color.parseColor("#64748B") : Color.parseColor("#F8FAFC")
            );
            rv.setInt(
                    R.id.widget_chk_row_title,
                    "setPaintFlags",
                    item.done
                            ? (Paint.ANTI_ALIAS_FLAG | Paint.STRIKE_THRU_TEXT_FLAG)
                            : Paint.ANTI_ALIAS_FLAG
            );
            rv.setTextViewText(R.id.widget_chk_row_meta, item.meta != null ? item.meta : "");

            Intent fillInIntent = new Intent();
            fillInIntent.putExtra(BeliverChecklistWidgetProvider.EXTRA_ITEM_ID, item.id);
            fillInIntent.putExtra(BeliverChecklistWidgetProvider.EXTRA_ITEM_KIND, item.kind);
            fillInIntent.putExtra(BeliverChecklistWidgetProvider.EXTRA_TOPIC_ID, item.topicId != null ? item.topicId : "");
            fillInIntent.putExtra(BeliverChecklistWidgetProvider.EXTRA_CUSTOM_ID, item.customId != null ? item.customId : "");
            rv.setOnClickFillInIntent(R.id.widget_chk_row_root, fillInIntent);

            return rv;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 2;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return false;
        }
    }
}
